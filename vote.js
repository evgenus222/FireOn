(()=> {
  const form=document.getElementById("fireon-vote-form");
  const $=id=>document.getElementById(id);
  const api=String(window.FIREON_VOTE_API||window.FIREON_ADMIN_API||"").replace(/\/+$/, "");
  const status=$("vote-message");
  const show=(text,type="error")=>{
    if(!status)return;
    status.textContent=text;
    status.dataset.state=type;
    status.hidden=false;
    status.scrollIntoView({behavior:"smooth",block:"center"});
  };
  if(!form){console.error("FIREON vote: form not found");return;}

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
    if(!api){show("Не удалось подключиться к серверу голосования. Попробуй обновить страницу чуть позже.");return;}
    if(!form.reportValidity()){show("Пожалуйста, заполни все поля, включая все 17 номинаций.");return;}
    const nick=$("voter-nick").value.trim();
    const email=$("voter-email").value.trim();
    if(!nick||!email){show("Заполни игровой ник и электронную почту.");return;}

    const votes={};
    document.querySelectorAll(".nomination").forEach(card=>{
      const id=card.dataset.id,select=card.querySelector("select");
      const custom=card.querySelector(".custom-answer");
      const field=card.querySelector("input:not(.custom-answer),textarea");
      votes[id]=select?(select.value==="__custom"?(custom?.value||"").trim():select.value):(field?.value||"").trim();
    });
    if(Object.values(votes).some(value=>!String(value).trim())){
      show("Не все номинации заполнены. Проверь ответы и попробуй снова.");return;
    }

    const button=$("submit-vote");
    button.disabled=true;
    show("Отправляем голос… Не закрывай страницу, пожалуйста.","pending");
    try{
      const response=await fetch(api+"/api/vote/submit",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({nick,email,votes})
      });
      const raw=await response.text();
      let data={};try{data=raw?JSON.parse(raw):{};}catch{}
      if(!response.ok)throw new Error(data.error||("Сервер ответил ошибкой ("+response.status+")."));
      if(data.ok!==true)throw new Error(data.error||"Сервер не подтвердил сохранение голоса.");
      // Не очищаем ответы автоматически: пользователь видит, что именно отправил.
      button.textContent="Голос отправлен ✓";
      button.disabled=true;
      show("Голос успешно сохранён! Спасибо за участие в премии FIREON ✦ Ответы оставлены на странице, повторно отправить их с этой почты нельзя.","success");
    }catch(error){
      console.error("FIREON vote submit:",error);
      show(error.message||"Не удалось отправить голос. Ответы сохранены на странице — попробуй ещё раз.");
      button.disabled=false;
    }
  });
})();