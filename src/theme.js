const key='ala.apariencia';
const preferences=['oscuro','claro'];
let initial='claro';
try{const saved=localStorage.getItem(key);if(preferences.includes(saved))initial=saved}catch{}
function apply(value){
  document.documentElement.dataset.theme=value;
  document.querySelector('meta[name="theme-color"]').content=value==='oscuro'?'#161411':'#f7f3ec';
  const switcher=document.getElementById('theme');
  if(switcher){switcher.value=value;switcher.setAttribute('aria-label','Apariencia del menú')}
  const toggle=document.getElementById('theme-toggle');
  if(toggle){
    const label=value==='oscuro'?'Cambiar a modo claro':'Cambiar a modo oscuro';
    toggle.textContent=value==='oscuro'?'☀':'☾';
    toggle.setAttribute('aria-label',label);toggle.title=label;
  }
}
function choose(value){
  if(!preferences.includes(value))return;
  apply(value);try{localStorage.setItem(key,value)}catch{}
}
apply(initial);
document.addEventListener('DOMContentLoaded',()=>{
 apply(initial);
 document.getElementById('theme').onchange=ev=>choose(ev.target.value);
 const toggle=document.getElementById('theme-toggle');
 if(toggle)toggle.onclick=()=>choose(document.documentElement.dataset.theme==='oscuro'?'claro':'oscuro');
});
