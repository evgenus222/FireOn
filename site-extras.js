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

/* FIREON birthday quest: eight subtle sparks on the three public pages */
(function(){
  const TOTAL=8, STORAGE_KEY='fireon_birthday_sparks_v3';
  const page=document.body.classList.contains('page-home')?'home':document.body.classList.contains('page-wiki')?'wiki':document.body.classList.contains('page-join')?'join':'';
  if(!page)return;
  const placements={
    home:[['.hero-section','top:30%;right:12%'],['.origins-preview-grid','top:18%;left:5%'],['.world-gallery-new','bottom:14%;right:8%']],
    wiki:[['.wiki-intro','top:47%;right:8%'],['.wiki-layout','top:24%;left:4%'],['.origin-info','bottom:12%;right:8%']],
    join:[['.join-hero','top:54%;right:10%'],['.steps-grid','bottom:12%;left:8%']]
  };
  const hints=[
    'Первая искра оставила след там, где начинается FIREON.',
    'Следующая прячется среди историй и видов мира.',
    'Загляни туда, где выбирают своё происхождение.',
    'Вики хранит больше, чем просто правила.',
    'Ищи рядом с тем, что помогает ориентироваться в мире.',
    'Остался путь для тех, кто только начинает играть.',
    'Присмотрись к шагам навстречу новому миру.',
    'Последняя искра совсем близко. Проверь страницы ещё раз.'
  ];
  let found=[];
  try{found=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');if(!Array.isArray(found))found=[];}catch(e){found=[];}
  const validIds=new Set(['home-1','home-2','home-3','wiki-1','wiki-2','wiki-3','join-1','join-2']);
  found=found.filter(id=>validIds.has(id));
  let modal=null,hud=null,toastTimer=null;
  function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(found));}catch(e){}}
  function buildModal(){
    if(modal)return modal;
    modal=document.createElement('div');modal.className='birthday-egg';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Поздравление FIREON');
    modal.innerHTML=`
      <section class="birthday-card">
        <button class="birthday-close" type="button" aria-label="Закрыть">×</button>
        <div class="birthday-spark" aria-hidden="true">✦</div>
        <div class="birthday-kicker">FIREON / SECRET UNLOCKED</div>
        <div class="birthday-intro">
          <h2>Все искры <span>найдены.</span></h2>
          <p>Ты заметил то, что было скрыто на страницах FIREON, и собрал все восемь искр. Остался последний шаг.</p>
          <div class="birthday-rule"></div><p class="birthday-main">Готов зажечь огонь?</p>
          <button class="birthday-action birthday-begin" type="button">Зажечь огонь</button>
        </div>
        <div class="birthday-finale" hidden>
          <div class="birthday-spark birthday-big-spark" aria-hidden="true">✦</div>
          <div class="birthday-kicker">FIREON / BIRTHDAY QUEST COMPLETE</div>
          <h2>Ты нашёл <span>все искры!</span></h2>
          <div class="birthday-rule"></div>
          <p>Когда-то всё началось с одной идеи. Теперь это целый мир, в котором появляются истории, приключения и новые искорки.</p>
          <p class="birthday-main">Поздравляю! Ты прошёл тайный квест FIREON.</p>
          <div class="birthday-sign">С днём рождения, <strong>_EvgeNus_</strong>!</div>
          <div class="birthday-date">7 ДЕКАБРЯ · СОЗДАТЕЛЬ FIREON</div>
          <p class="birthday-prize">🎁 Сделай скриншот этого поздравления и отправь его _EvgeNus_. В награду получишь праздничный голубой ник на сервере!</p>
          <button class="birthday-action birthday-again" type="button">Посмотреть ещё раз</button>
        </div>
      </section>`;
    document.body.appendChild(modal);
    const close=()=>{modal.classList.remove('is-open');document.body.classList.remove('birthday-open');};
    modal.querySelector('.birthday-close').addEventListener('click',close);
    modal.addEventListener('click',e=>{if(e.target===modal)close();});
    modal.querySelector('.birthday-begin').addEventListener('click',()=>{modal.querySelector('.birthday-intro').hidden=true;modal.querySelector('.birthday-finale').hidden=false;});
    modal.querySelector('.birthday-again').addEventListener('click',()=>{modal.querySelector('.birthday-finale').hidden=true;modal.querySelector('.birthday-intro').hidden=false;});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('is-open'))close();});
    return modal;
  }
  function openFinale(){buildModal();modal.querySelector('.birthday-intro').hidden=false;modal.querySelector('.birthday-finale').hidden=true;document.body.classList.add('birthday-open');requestAnimationFrame(()=>modal.classList.add('is-open'));}
  function makeHud(){
    if(hud)return hud;
    hud=document.createElement('button');hud.type='button';hud.className='birthday-hunt-hud';hud.setAttribute('aria-live','polite');
    hud.addEventListener('click',()=>{if(found.length===TOTAL)openFinale();else showToast('Ищи едва заметные искры на главной, вики и странице «Как начать».');});
    document.body.appendChild(hud);return hud;
  }
  function updateHud(){if(!found.length)return;makeHud();hud.textContent=found.length===TOTAL?'✦ Квест завершён · поздравление':'✦ Искры: '+found.length+' / '+TOTAL;hud.classList.toggle('is-complete',found.length===TOTAL);}
  function showToast(message){
    let toast=document.querySelector('.birthday-hunt-toast');
    if(!toast){toast=document.createElement('div');toast.className='birthday-hunt-toast';toast.setAttribute('role','status');document.body.appendChild(toast);}
    toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3200);
  }
  function collect(id,button){
    if(found.includes(id))return;
    found.push(id);save();button.classList.add('is-found');button.disabled=true;
    const remaining=TOTAL-found.length;
    showToast(remaining?'Искорка поймана! '+hints[found.length-1]:'Последняя искра! Все восемь найдены. Поздравление открыто.');
    updateHud();if(found.length===TOTAL)setTimeout(openFinale,1100);
  }
  function placeSparks(){
    (placements[page]||[]).forEach((item,index)=>{
      const target=document.querySelector(item[0]);if(!target)return;
      if(getComputedStyle(target).position==='static')target.style.position='relative';
      const id=page+'-'+(index+1),spark=document.createElement('button');
      spark.type='button';spark.className='birthday-hidden-spark';spark.dataset.sparkId=id;spark.textContent='·';
      spark.setAttribute('aria-label',found.includes(id)?'Искорка уже найдена':'Проверить место на наличие искры');spark.style.cssText=item[1];
      if(found.includes(id)){spark.classList.add('is-found');spark.disabled=true;}else spark.addEventListener('click',()=>collect(id,spark));
      target.appendChild(spark);
    });
  }
  placeSparks();updateHud();if(found.length===TOTAL)setTimeout(openFinale,500);
})();
