'use strict';
const canvas = document.querySelector('#rain');
const ctx = canvas.getContext('2d');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
let enabled = !preference.matches, timer, drops = [];
function resize(){canvas.width=innerWidth;canvas.height=innerHeight;drops=Array.from({length:Math.ceil(canvas.width/18)},()=>Math.random()*canvas.height/18);}
function draw(){ctx.fillStyle='rgba(12,9,16,.18)';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.font='13px monospace';ctx.fillStyle='#9566d5';drops.forEach((y,i)=>{ctx.fillText('01:./░▒'[Math.floor(Math.random()*7)],i*18,y*18);drops[i]=y*18>canvas.height&&Math.random()>.97?0:y+1;});}
function update(){clearInterval(timer);canvas.hidden=!enabled;if(enabled){resize();timer=setInterval(draw,90);}}
addEventListener('resize',resize);preference.addEventListener('change',()=>{enabled=!preference.matches;update();});document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInterval(timer);else update();});update();
