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

/* FIREON birthday easter egg: discover it by tapping the fox mascot */
(function(){
  const taps=[];
  let modal=null;
  let openedAt=0;
  let collected=0;
  let activeSpark=null;
  function build(){
    if(modal)return modal;
    modal=document.createElement('div');
    modal.className='birthday-egg';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-label','Секретное испытание FIREON');
    modal.innerHTML=`
      <section class="birthday-card">
        <button class="birthday-close" type="button" aria-label="Закрыть">×</button>
        <div class="birthday-spark" aria-hidden="true">✦</div>
        <div class="birthday-kicker">FIREON / HIDDEN TRIAL</div>
        <div class="birthday-intro">
          <h2>Ты нашёл <span>искорку.</span></h2>
          <p>Но она слишком слаба, чтобы зажечь большой огонь. Помоги ей собрать ещё пять искр.</p>
          <button class="birthday-action birthday-begin" type="button">Начать испытание</button>
        </div>
        <div class="birthday-game" hidden>
          <h2>Собери <span>пламя.</span></h2>
          <p class="birthday-instruction">Нажимай на появляющиеся искры, пока огонь не разгорелся.</p>
          <div class="birthday-progress" aria-label="Прогресс"><span></span></div>
          <div class="birthday-progress-label" aria-live="polite">Искры: 0 / 5</div>
          <div class="birthday-arena" aria-label="Поле для сбора искр"></div>
        </div>
        <div class="birthday-finale" hidden>
          <div class="birthday-spark birthday-big-spark" aria-hidden="true">✦</div>
          <div class="birthday-kicker">SECRET UNLOCKED</div>
          <h2>Седьмая <span>искра.</span></h2>
          <div class="birthday-rule"></div>
          <p>У каждого огня есть тот, кто зажёг его первым.</p>
          <p>Одна идея стала целым миром, в котором появились истории, приключения и новые искорки.</p>
          <p class="birthday-main">И этот огонь продолжает гореть благодаря тебе.</p>
          <div class="birthday-sign">С днём рождения, <strong>_EvgeNus_</strong>!</div>
          <div class="birthday-date">7 ДЕКАБРЯ · СОЗДАТЕЛЬ FIREON</div>
          <button class="birthday-action birthday-again" type="button">Пройти ещё раз</button>
        </div>
      </section>`;
    document.body.appendChild(modal);
    const close=()=>{modal.classList.remove('is-open');document.body.classList.remove('birthday-open');};
    modal.querySelector('.birthday-close').addEventListener('click',close);
    modal.addEventListener('click',e=>{if(e.target===modal&&Date.now()-openedAt>450)close();});
    modal.querySelector('.birthday-begin').addEventListener('click',startTrial);
    modal.querySelector('.birthday-again').addEventListener('click',startTrial);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('is-open'))close();});
    return modal;
  }
  function startTrial(){
    collected=0;
    const intro=modal.querySelector('.birthday-intro');
    const game=modal.querySelector('.birthday-game');
    const finale=modal.querySelector('.birthday-finale');
    intro.hidden=true;finale.hidden=true;game.hidden=false;
    const arena=modal.querySelector('.birthday-arena');
    const progress=modal.querySelector('.birthday-progress span');
    const label=modal.querySelector('.birthday-progress-label');
    arena.innerHTML='';
    function spawnSpark(){
      if(collected>=5){
        game.hidden=true;finale.hidden=false;return;
      }
      if(activeSpark)activeSpark.remove();
      const spark=document.createElement('button');
      spark.type='button';spark.className='birthday-target';
      spark.textContent='✦';spark.setAttribute('aria-label','Поймать искру');
      spark.style.left=(12+Math.random()*76)+'%';
      spark.style.top=(14+Math.random()*68)+'%';
      spark.addEventListener('click',()=>{
        collected++;
        label.textContent='Искры: '+collected+' / 5';
        progress.style.width=(collected*20)+'%';
        spark.classList.add('caught');
        activeSpark=null;
        if(collected>=5){setTimeout(()=>{game.hidden=true;finale.hidden=false;},180);}
        else setTimeout(spawnSpark,180);
      },{once:true});
      activeSpark=spark;arena.appendChild(spark);
    }
    spawnSpark();
  }
  function reveal(){
    build();
    openedAt=Date.now();
    document.body.classList.add('birthday-open');
    requestAnimationFrame(()=>modal.classList.add('is-open'));
  }
  const fox=document.querySelector('.hero-mascot');
  if(!fox)return;
  fox.style.cursor='pointer';
  fox.tabIndex=0;
  fox.setAttribute('role','button');
  fox.setAttribute('aria-label','Лиса FIREON. Найди семь искр.');
  function tap(){
    const now=Date.now();
    taps.push(now);
    while(taps.length&&now-taps[0]>5000)taps.shift();
    fox.classList.remove('fox-secret-tap');
    void fox.offsetWidth;
    fox.classList.add('fox-secret-tap');
    if(taps.length>=7){taps.length=0;reveal();}
  }
  fox.addEventListener('click',tap);
  fox.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();tap();}
  });
})();
