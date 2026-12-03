const key='ala.apariencia';
const preferences=['oscuro','claro'];
let initial='oscuro';
try{const saved=localStorage.getItem(key);if(preferences.includes(saved))initial=saved}catch{}
function apply(value){
  document.documentElement.dataset.theme=value;
  document.querySelector('meta[name="theme-color"]').content=value==='oscuro'?'#0e0e0e':'#171411';
  const switcher=document.getElementById('theme');
  if(switcher){switcher.value=value;switcher.setAttribute('aria-label','Apariencia del menú')}
}
apply(initial);
document.addEventListener('DOMContentLoaded',()=>{
 apply(initial);
 document.getElementById('theme').onchange=ev=>{
   const value=ev.target.value;if(!preferences.includes(value))return;
   apply(value);try{localStorage.setItem(key,value)}catch{}
 };
});
