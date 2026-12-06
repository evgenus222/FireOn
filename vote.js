(()=> {
  const form=document.getElementById("fireon-vote-form");
  const $=id=>document.getElementById(id);
  const api=String(window.FIREON_VOTE_API||window.FIREON_ADMIN_API||"").replace(/\\/+$/,"");
  const message=text=>{const el=$("vote-message");if(el)el.textContent=text;};
  if(!form){console.error("FIREON vote: form not found");return;}

  // Все ответы номинаций обязательны; поле собственного варианта обязательно только при его выборе.
  document.querySelectorAll(".nomination").forEach(card=>{
    const select=card.querySelector("select");
    const field=card.querySelector("input:not(.custom-answer),textarea");
    const custom=card.querySelector(".custom-answer");
    if(select)select.required=true;
    if(field)field.required=true;
    if(custom){custom.required=false;custom.hidden=true;}
    if(select&&custom){
      select.addEventListener("change",()=>{
        const active=select.value==="__custom";
        custom.hidden=!active;
        custom.required=active;
        if(!active)custom.value="";
        else custom.focus();
      });
    }
  });

  form.addEventListener("submit",async event=>{
    event.preventDefault();
    message("");
    if(!api){message("Не удалось подключиться к серверу голосования. Попробуй обновить страницу чуть позже.");return;}
    if(!form.reportValidity()){
      message("Пожалуйста, заполни все поля. Мы подсветили поле, которое нужно проверить.");
      return;
    }
    const nick=$("voter-nick").value.trim();
    const email=$("voter-email").value.trim();
    if(!nick||!email){message("Заполни игровой ник и электронную почту.");return;}

    const votes={};
    document.querySelectorAll(".nomination").forEach(card=>{
      const id=card.dataset.id;
      const select=card.querySelector("select");
      const custom=card.querySelector(".custom-answer");
      const field=card.querySelector("input:not(.custom-answer),textarea");
      const value=select?(select.value==="__custom"?(custom?.value||"").trim():select.value):(field?.value||"").trim();
      votes[id]=value;
    });
    const missing=Object.entries(votes).filter(([,value])=>!String(value).trim()).map(([key])=>key);
    if(missing.length){message("Заполни все 17 номинаций, прежде чем отправлять голос.");return;}

    const button=$("submit-vote");
    button.disabled=true;
    message("Отправляем и сохраняем твой голос…");
    try{
      const response=await fetch(api+"/api/vote/submit",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({nick,email,votes})
      });
      const raw=await response.text();
      let data={};
      try{data=raw?JSON.parse(raw):{};}catch{}
      if(!response.ok)throw new Error(data.error||("Сервер ответил ошибкой ("+response.status+"). Попробуй ещё раз."));
      if(!data.ok)throw new Error(data.error||"Сервер не подтвердил сохранение голоса. Попробуй ещё раз.");
      form.reset();
      document.querySelectorAll(".custom-answer").forEach(input=>{input.hidden=true;input.required=false;});
      message("Спасибо! Твой голос сохранён. FIREON помнит этот год вместе с тобой ✦");
    }catch(error){
      console.error("FIREON vote submit:",error);
      message(error.message||"Не удалось отправить голос. Проверь подключение к интернету и попробуй ещё раз.");
    }finally{
      button.disabled=false;
    }
  });
})();