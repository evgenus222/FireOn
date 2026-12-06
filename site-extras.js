(function () {
  function initEasterEgg() {
    document.querySelectorAll('footer p').forEach(p => {
      if (p.querySelector('.egg-dot')) return;
      const dot=document.createElement('button');dot.type='button';dot.className='egg-dot';
      dot.setAttribute('aria-label','Открыть секретную мини-игру');dot.title='Секрет FIREON';p.appendChild(dot);
    });
    let overlay=document.getElementById('egg-overlay');
    if(!overlay){
      overlay=document.createElement('div');overlay.id='egg-overlay';overlay.className='egg-overlay';
      overlay.innerHTML=`
      <div class="egg-game" role="dialog" aria-modal="true" aria-label="Хранитель огня">
        <div class="egg-kicker">FIREON / ENDLESS MODE</div><h3>Хранитель огня</h3>
        <p>Защищай искру от порывов ветра и капель воды. Нажимай на опасности, пока они не добрались до огня.</p>
        <div class="egg-stats"><span>Очки: <strong id="egg-score">0</strong></span><span>Жар: <strong id="egg-heat">100%</strong></span><span>Рекорд: <strong id="egg-best">0</strong></span></div>
        <div class="egg-heatbar"><span id="egg-heatbar"></span></div>
        <div class="egg-field" id="egg-field"><div class="egg-core" id="egg-core"><i></i></div></div>
        <p class="egg-result" id="egg-result" aria-live="polite">Нажми «Начать» и не дай огню погаснуть.</p>
        <div class="egg-actions"><button type="button" class="egg-start" id="egg-start">Начать</button><button type="button" class="egg-close" id="egg-close">Закрыть</button></div>
      </div>`;
      document.body.appendChild(overlay);
    }
    const field=overlay.querySelector('#egg-field'),scoreEl=overlay.querySelector('#egg-score'),heatEl=overlay.querySelector('#egg-heat'),bestEl=overlay.querySelector('#egg-best'),bar=overlay.querySelector('#egg-heatbar'),core=overlay.querySelector('#egg-core'),result=overlay.querySelector('#egg-result'),start=overlay.querySelector('#egg-start'),close=overlay.querySelector('#egg-close');
    let score=0,heat=100,best=0,running=false,spawnLoop=null,frameLoop=null,last=0,hazards=[];
    try{best=Number(localStorage.getItem('fireon_egg_best')||0)}catch(e){} bestEl.textContent=best;
    function paint(){heat=Math.max(0,Math.min(100,heat));heatEl.textContent=Math.ceil(heat)+'%';bar.style.width=heat+'%';core.style.setProperty('--flame-power',heat/100);core.classList.toggle('weak',heat<35);}
    function endGame(){
      running=false;clearInterval(spawnLoop);cancelAnimationFrame(frameLoop);hazards.forEach(h=>h.el.remove());hazards=[];
      core.classList.add('extinguished');result.textContent='Искра погасла. Итог: '+score+' очков. Нажми «Начать», чтобы попробовать снова.';start.textContent='Ещё раз';
      if(score>best){best=score;bestEl.textContent=best;try{localStorage.setItem('fireon_egg_best',String(best))}catch(e){}}
    }
    function damage(amount,msg){if(!running)return;heat-=amount;result.textContent=msg;paint();if(heat<=0)endGame();}
    function spawn(){
      if(!running)return;
      const type=Math.random()<.43?'water':Math.random()<.52?'wind':'ember';
      const el=document.createElement('button');el.type='button';el.className='egg-hazard '+type;
      el.textContent=type==='water'?'💧':type==='wind'?'〰':'✦';
      el.setAttribute('aria-label',type==='water'?'Капля воды: нажми, чтобы убрать':type==='wind'?'Порыв ветра: нажми, чтобы убрать':'Искра: +очки');
      const angle=Math.random()*Math.PI*2, radius=Math.max(field.clientWidth,field.clientHeight)*.62;
      const cx=field.clientWidth/2,cy=field.clientHeight/2;
      const x=Math.max(15,Math.min(field.clientWidth-15,cx+Math.cos(angle)*radius));
      const y=Math.max(15,Math.min(field.clientHeight-15,cy+Math.sin(angle)*radius));
      el.style.left=x+'px';el.style.top=y+'px';field.appendChild(el);
      const h={el,type,x,y,life:0};hazards.push(h);
      el.addEventListener('click',()=>{if(!running||!hazards.includes(h))return;hazards=hazards.filter(v=>v!==h);el.remove();if(type==='ember'){score+=3;scoreEl.textContent=score;heat=Math.min(100,heat+4);paint();result.textContent='Поймал искру! +3 очка и немного жара.'}else{score+=1;scoreEl.textContent=score;result.textContent=type==='water'?'Капля устранена!':'Порыв ветра рассеян!';}});
    }
    function tick(now){
      if(!running)return;const dt=Math.min(40,now-last||16);last=now;
      const cx=field.clientWidth/2,cy=field.clientHeight/2;
      hazards.forEach(h=>{
        const dx=cx-h.x,dy=cy-h.y,d=Math.hypot(dx,dy)||1;
        const speed=(h.type==='water'?0.052:h.type==='wind'?0.068:0.04)*dt*(1+score/180);
        h.x+=dx/d*speed;h.y+=dy/d*speed;h.el.style.left=h.x+'px';h.el.style.top=h.y+'px';
        if(d<30){h.el.remove();h.hit=true;damage(h.type==='water'?27:h.type==='wind'?18:0,h.type==='water'?'Вода попала в огонь! -27 жара':'Ветер сдул часть пламени! -18 жара');}
      });
      hazards=hazards.filter(h=>!h.hit&&h.el.isConnected);
      if(running)frameLoop=requestAnimationFrame(tick);
    }
    function startGame(){
      clearInterval(spawnLoop);cancelAnimationFrame(frameLoop);hazards.forEach(h=>h.el.remove());hazards=[];
      score=0;heat=100;running=true;last=0;scoreEl.textContent='0';start.textContent='Заново';core.classList.remove('extinguished');paint();
      result.textContent='Огонь горит. Убирай воду и ветер до столкновения!';spawn();spawnLoop=setInterval(spawn,850);frameLoop=requestAnimationFrame(tick);
    }
    document.querySelectorAll('.egg-dot').forEach(dot=>{if(dot.dataset.eggBound==='1')return;dot.dataset.eggBound='1';const openGame=()=>{overlay.classList.add('open');};dot.addEventListener('click',openGame);dot.addEventListener('pointerup',e=>{if(e.pointerType==='touch')openGame();});});
    start.addEventListener('click',startGame);
    function closeGame(){running=false;clearInterval(spawnLoop);cancelAnimationFrame(frameLoop);hazards.forEach(h=>h.el.remove());hazards=[];overlay.classList.remove('open');}
    close.addEventListener('click',closeGame);overlay.addEventListener('click',e=>{if(e.target===overlay)closeGame()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&overlay.classList.contains('open'))closeGame()});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initEasterEgg);else initEasterEgg();
})();

/* FIREON birthday quest + winter snowfall */
(function(){
  function initSnowfall(){
    if(document.getElementById('fireon-snowfall'))return;
    if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const layer=document.createElement('div');layer.id='fireon-snowfall';layer.className='fireon-snowfall';layer.setAttribute('aria-hidden','true');
    for(let i=0;i<34;i++){
      const flake=document.createElement('i');flake.className='fireon-snowflake';
      flake.style.left=(Math.random()*100)+'%';
      flake.style.setProperty('--snow-size',(2+Math.random()*4)+'px');
      flake.style.setProperty('--snow-duration',(9+Math.random()*13)+'s');
      flake.style.setProperty('--snow-delay',(-Math.random()*20)+'s');
      flake.style.setProperty('--snow-drift',(-35+Math.random()*70)+'px');
      flake.style.setProperty('--snow-opacity',(0.22+Math.random()*0.48).toFixed(2));
      layer.appendChild(flake);
    }
    document.body.appendChild(layer);
  }
  initSnowfall();
})();
(function(){
  const TOTAL=8, STORAGE_KEY='fireon_birthday_sparks_v3', DISMISS_KEY='fireon_birthday_quest_dismissed_v1';
  const page=document.body.classList.contains('page-home')?'home':document.body.classList.contains('page-wiki')?'wiki':document.body.classList.contains('page-join')?'join':'';
  const placements={
    home:[['.hero-section','top:30%;right:12%'],['.origins-preview-grid','top:18%;left:5%'],['.world-gallery-new','bottom:14%;right:8%']],
    wiki:[['.wiki-intro','top:47%;right:8%'],['.wiki-layout','top:24%;left:4%'],['.origin-info','bottom:12%;right:8%']],
    join:[['.join-hero','top:54%;right:10%'],['.steps-grid','bottom:12%;left:8%']]
  };
  const hints=[
    'Первая искра прячется там, где FIREON встречает тебя.',
    'Вглядись в блок с происхождениями на главной.',
    'Осмотри галерею мест и видов мира.',
    'В библиотеке знаний есть вступление. Не пролистывай его слишком быстро.',
    'Открой панель с выбранным происхождением в вики.',
    'У страницы подключения тоже есть своя маленькая тайна.',
    'Три шага до нового мира. Проверь область с инструкцией.',
    'Последняя искра была ближе, чем казалось. Теперь собери их все!'
  ];
  let found=[];
  try{found=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');if(!Array.isArray(found))found=[];}catch(e){found=[];}
  function isDismissed(){try{return localStorage.getItem(DISMISS_KEY)==='1';}catch(e){return false;}}
  function dismissQuest(){try{localStorage.setItem(DISMISS_KEY,'1');}catch(e){}if(modal){stopTrialMotion();modal.classList.remove('is-open');}document.body.classList.remove('birthday-open');if(hud)hud.remove();}
  const validIds=new Set(['home-1','home-2','home-3','wiki-1','wiki-2','wiki-3','join-1','join-2']);
  found=found.filter(id=>validIds.has(id));
  let modal=null,hud=null,toastTimer=null;
  function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(found));}catch(e){}}
  function showToast(message){
    let toast=document.querySelector('.birthday-hunt-toast');
    if(!toast){toast=document.createElement('div');toast.className='birthday-hunt-toast';toast.setAttribute('role','status');document.body.appendChild(toast);}
    toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3600);
  }
  function buildModal(){
    if(modal)return modal;
    modal=document.createElement('div');modal.className='birthday-egg';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Финальное испытание FIREON');
    modal.innerHTML='<section class="birthday-card"><button class="birthday-close" type="button" aria-label="Закрыть">×</button><div class="birthday-intro"><div class="birthday-spark" aria-hidden="true">✦</div><div class="birthday-kicker">FIREON / SECRET UNLOCKED</div><h2>Все искры <span>найдены.</span></h2><p>Ты собрал все восемь искр. Но последняя тайна откроется только тому, кто сможет вернуть свет пяти маленьким огонькам.</p><div class="birthday-rule"></div><p class="birthday-instruction">Лови появляющиеся искры в этой области. Их всего пять!</p><div class="birthday-arena" aria-label="Поле финального испытания"></div><div class="birthday-progress"><span></span></div><div class="birthday-progress-label" aria-live="polite">Огоньки: 0 / 5</div></div><div class="birthday-finale" hidden><div class="birthday-spark birthday-big-spark" aria-hidden="true">✦</div><div class="birthday-kicker">FIREON / BIRTHDAY QUEST COMPLETE</div><h2>Ты нашёл <span>все искры!</span></h2><div class="birthday-rule"></div><p>Когда-то всё началось с одной идеи. Теперь это целый мир, в котором появляются истории, приключения и новые искорки.</p><p class="birthday-main">Ты прошёл тайный квест FIREON и зажёг праздничный огонь!</p><div class="birthday-sign">С днём рождения, <strong>_EvgeNus_</strong>!</div><div class="birthday-date">7 ДЕКАБРЯ · СОЗДАТЕЛЬ FIREON</div><p class="birthday-prize">🎁 Сделай скриншот этого поздравления и отправь его _EvgeNus_. В награду получишь праздничный голубой ник на сервере!</p><div class="birthday-actions"><button class="birthday-action birthday-again" type="button">Посмотреть ещё раз</button><button class="birthday-action birthday-dismiss" type="button">Больше не показывать</button></div></div></section>';
    document.body.appendChild(modal);
    const arenaLayer=modal.querySelector('.birthday-arena');
    modal.appendChild(arenaLayer);
    const close=()=>{stopTrialMotion();modal.classList.remove('is-open');document.body.classList.remove('birthday-open');};
    modal.querySelector('.birthday-close').addEventListener('click',close);
    // Клик мимо огонька не закрывает испытание: закрытие только крестиком или Escape.
    modal.querySelector('.birthday-again').addEventListener('click',()=>{modal.querySelector('.birthday-finale').hidden=true;modal.querySelector('.birthday-intro').hidden=false;resetTrial();});
    modal.querySelector('.birthday-dismiss').addEventListener('click',dismissQuest);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('is-open'))close();});
    resetTrial();return modal;
  }
  let caught=0,trialMoveFrame=null,lastTrialFrame=0,trialSparks=[];
  function stopTrialMotion(){
    if(trialMoveFrame!==null){cancelAnimationFrame(trialMoveFrame);trialMoveFrame=null;}
    trialSparks.forEach(item=>{if(item.animation)item.animation.cancel();});
    lastTrialFrame=0;trialSparks=[];
  }
  function resetTrial(){
    if(!modal)return;
    stopTrialMotion();caught=0;const arena=modal.querySelector('.birthday-arena');arena.innerHTML='';trialSparks=[];
    modal.querySelector('.birthday-progress span').style.width='0%';
    modal.querySelector('.birthday-progress-label').textContent='Огоньки: 0 / 5';
    for(let index=0;index<5;index++){
      const spark=document.createElement('button');spark.type='button';spark.className='birthday-target';spark.textContent='✦';
      spark.setAttribute('aria-label','Поймать огонёк '+(index+1));
      const size=42,x=Math.random()*Math.max(1,window.innerWidth-size),y=Math.random()*Math.max(1,window.innerHeight-size);
      spark.style.left=x+'px';spark.style.top=y+'px';
      const points=[{left:x,top:y}];
      for(let point=1;point<5;point++){
        points.push({
          left:Math.random()*Math.max(1,window.innerWidth-size),
          top:Math.random()*Math.max(1,window.innerHeight-size)
        });
      }
      const keyframes=points.map(point=>({left:point.left+'px',top:point.top+'px'}));
      const animation=spark.animate(keyframes,{
        duration:6500+Math.random()*6500,
        iterations:Infinity,
        direction:'alternate',
        easing:'ease-in-out'
      });
      const item={spark,animation};trialSparks.push(item);
      spark.addEventListener('click',()=>{
        if(spark.disabled)return;spark.disabled=true;spark.classList.add('caught');caught++;
        modal.querySelector('.birthday-progress span').style.width=(caught*20)+'%';
        modal.querySelector('.birthday-progress-label').textContent='Огоньки: '+caught+' / 5';
        if(caught===5){stopTrialMotion();setTimeout(()=>{modal.querySelector('.birthday-intro').hidden=true;modal.querySelector('.birthday-finale').hidden=false;},350);}
      });
      arena.appendChild(spark);
    }
  }
  function openFinale(){if(isDismissed())return;buildModal();modal.querySelector('.birthday-intro').hidden=false;modal.querySelector('.birthday-finale').hidden=true;resetTrial();document.body.classList.add('birthday-open');requestAnimationFrame(()=>{modal.classList.add('is-open');});}
  function makeHud(){
    if(isDismissed())return null;
    if(hud)return hud;hud=document.createElement('button');hud.type='button';hud.className='birthday-hunt-hud';hud.setAttribute('aria-live','polite');
    hud.addEventListener('click',()=>{if(found.length===TOTAL)openFinale();else showToast('Ищи едва заметные искры на трёх страницах: главной, вики и «Как начать».');});
    document.body.appendChild(hud);return hud;
  }
  function updateHud(){if(isDismissed()){if(hud)hud.remove();hud=null;return;}if(!found.length)return;makeHud();if(!hud)return;hud.textContent=found.length===TOTAL?'✦ Все искры найдены':'✦ Искры: '+found.length+' / '+TOTAL;hud.classList.toggle('is-complete',found.length===TOTAL);}
  function collect(id,button){
    if(found.includes(id))return;found.push(id);save();button.classList.add('is-found');button.disabled=true;
    const remaining=TOTAL-found.length;
    showToast(remaining?'Искорка поймана! '+hints[found.length-1]:'Последняя искра! Все восемь собраны. Открылось финальное испытание!');
    updateHud();if(found.length===TOTAL)setTimeout(openFinale,900);
  }
  function placeSparks(){
    (placements[page]||[]).forEach((item,index)=>{
      const target=document.querySelector(item[0]);if(!target)return;
      if(getComputedStyle(target).position==='static')target.style.position='relative';
      const id=page+'-'+(index+1),spark=document.createElement('button');spark.type='button';spark.className='birthday-hidden-spark';spark.dataset.sparkId=id;spark.textContent='✧';
      spark.setAttribute('aria-label',found.includes(id)?'Искорка уже найдена':'Проверить место на наличие искры');spark.style.cssText=item[1];
      if(found.includes(id)){spark.classList.add('is-found');spark.disabled=true;}else spark.addEventListener('click',()=>collect(id,spark));
      target.appendChild(spark);
    });
  }
  placeSparks();updateHud();if(found.length===TOTAL&&!isDismissed())setTimeout(openFinale,500);
})();
