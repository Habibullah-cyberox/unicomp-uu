/* UniComp v3 — frontend logic. Data comes from data.js (window.UC). */
(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const tk=n=>'৳ '+Number(n).toLocaleString('en-US');
const P=id=>UC.products.find(p=>p.id===id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function toast(m){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.append(t)}t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),2300)}

/* API helpers */
async function apiCall(fn, ...args) {
  try {
    return await fn(...args);
  } catch (e) {
    if (e.fields) {
      // Show field errors
      Object.entries(e.fields).forEach(([field, msg]) => {
        const input = $(`[name="${field}"]`);
        if (input) {
          const wrapper = input.closest('.f, .chk');
          if (wrapper) {
            wrapper.classList.add('bad');
            let err = $('.err', wrapper);
            if (!err) { err = document.createElement('div'); err.className = 'err'; wrapper.append(err); }
            err.textContent = msg;
          }
        }
      });
    }
    toast(e.message || 'Request failed');
    throw e;
  }
}

/* cart & wishlist - hybrid: API for logged in, localStorage for guests */
let useApiCart = false;
let useApiWish = false;

async function checkAuth() {
  try {
    await UC_API.auth.me();
    useApiCart = true;
    useApiWish = true;
  } catch {
    useApiCart = false;
    useApiWish = false;
  }
}

const cart = () => store.get('uc-cart', {});
const wish = () => store.get('uc-wish', []);

function badge() {
  const n = Object.values(cart()).reduce((a, b) => a + b, 0);
  $$('.cart-n').forEach(e => { e.textContent = n; e.hidden = !n });
}

async function addCart(id, q = 1) {
  if (useApiCart) {
    await apiCall(UC_API.cart.add, id, q);
  } else {
    const c = cart();
    c[id] = (c[id] || 0) + q;
    store.set('uc-cart', c);
  }
  badge();
  toast('Added: ' + P(id).name);
}

async function toggleWish(id, btn) {
  if (useApiWish) {
    const w = wish();
    const on = !w.includes(id);
    if (on) {
      await apiCall(UC_API.wishlist.add, id);
    } else {
      await apiCall(UC_API.wishlist.remove, id);
    }
  } else {
    let w = wish();
    const on = !w.includes(id);
    w = on ? [...w, id] : w.filter(x => x !== id);
    store.set('uc-wish', w);
    if (btn) {
      btn.classList.toggle('on', on);
      btn.textContent = on ? '♥' : '♡';
    }
    $$('.wish-n').forEach(e => e.textContent = w.length);
  }
  toast(wish().includes(id) ? 'Saved to wishlist' : 'Removed from wishlist');
}
/* product card */
function card(p,o={}){const w=wish().includes(p.id),off=p.old?Math.round(100-p.price/p.old*100):0;
return `<article class="pc reveal" data-id="${p.id}" data-s="${esc(p.cat)}" data-price="${p.price}" data-name="${esc(p.name.toLowerCase())}">
${p.badge?`<span class="tag ${p.badge==='Offer'?'bad':p.badge==='New'?'ok':''}">${p.badge}</span>`:''}<button class="heart ${w?'on':''}" aria-label="Wishlist">${w?'♥':'♡'}</button>
<a class="ph" href="product.html?id=${p.id}"><img loading="lazy" src="../assets/products/${p.img}.webp" alt="${esc(p.name)}"></a>
<div class="bd"><h3><a href="product.html?id=${p.id}">${esc(p.name)}</a></h3><div class="m">${esc(p.cat)} · by ${esc(p.seller)}</div>
<div class="star">${'★'.repeat(Math.round(p.rating))}<span class="m"> ${p.rating} (${p.reviews})</span></div>
<div class="pr"><span class="price">${tk(p.price)}${p.old?`<span class="old">${tk(p.old)}</span>`:''}</span>${off?`<span class="pill bad">-${off}%</span>`:''}</div>
${o.plain?'':`<button class="btn p sm add" ${p.stock?'':'disabled'}>${p.stock?'🛒 Add to Cart':'Out of stock'}</button>`}</div></article>`}
function renderGrids(){$$('[data-products]').forEach(g=>{let l=UC.products.slice();const a=g.dataset;
 if(a.ids)l=a.ids.split(',').map(P);if('wish'in a&&wish().length)l=wish().map(P).filter(Boolean);if(a.cat)l=l.filter(p=>p.cat===a.cat);if(a.exclude)l=l.filter(p=>p.id!==a.exclude);if(a.limit)l=l.slice(0,+a.limit);
 g.innerHTML=l.map(p=>card(p,{plain:'plain'in a})).join('')})}
function cardEvents(){document.addEventListener('click',e=>{const c=e.target.closest('.pc');if(!c)return;const id=c.dataset.id;
  if(e.target.closest('.heart')){const h=e.target.closest('.heart');toggleWish(id,h);if(!h.classList.contains('on')&&c.closest('[data-wish]'))c.remove()}else if(e.target.closest('.add'))addCart(id)})}
/* shop filters */
function shop(){const g=$('#shop-grid');if(!g)return;const q0=new URLSearchParams(location.search);
 const cats=[...new Set(UC.products.map(p=>p.cat))];
 $('#cat-filters').innerHTML=cats.map(c=>`<label><input type="checkbox" value="${esc(c)}" ${q0.get('category')===c?'checked':''}>${esc(c)}<span>${UC.products.filter(p=>p.cat===c).length}</span></label>`).join('');
 const s=$('#shop-q');s.value=q0.get('q')||'';const mx=$('#price-max');mx.max=Math.max(...UC.products.map(p=>p.price));mx.value=mx.max;
 function run(){const q=s.value.trim().toLowerCase(),cs=$$('#cat-filters input:checked').map(i=>i.value),m=+mx.value,stock=$('#in-stock').checked;
  let l=UC.products.filter(p=>(!q||(p.name+p.cat).toLowerCase().includes(q))&&(!cs.length||cs.includes(p.cat))&&p.price<=m&&(!stock||p.stock));
  const so=$('#sort').value;if(so==='lo')l.sort((a,b)=>a.price-b.price);if(so==='hi')l.sort((a,b)=>b.price-a.price);if(so==='rt')l.sort((a,b)=>b.rating-a.rating);
  g.innerHTML=l.length?l.map(p=>card(p)).join(''):'<div class="empty card" style="grid-column:1/-1"><h3>No products found</h3><p>Try a different search or clear the filters.</p></div>';
  $('#count').textContent=`Showing ${l.length} of ${UC.products.length} products`;$('#price-out').textContent=tk(m);reveal()}
 $$('#shop-q,#price-max,#in-stock,#sort,#cat-filters').forEach(e=>e.addEventListener('input',run));
 $('#reset').onclick=()=>{s.value='';mx.value=mx.max;$('#in-stock').checked=false;$$('#cat-filters input').forEach(i=>i.checked=false);$('#sort').value='';run()};run()}
/* product detail */
function detail(){const root=$('#pd');if(!root)return;const p=P(new URLSearchParams(location.search).get('id'))||UC.products.find(x=>x.id==='hp-pavilion-laptop');
 document.title=p.name+' | UniComp';const imgs=[p.img,...UC.products.filter(x=>x.cat===p.cat&&x.id!==p.id).map(x=>x.img),...UC.products.filter(x=>x.id!==p.id).map(x=>x.img)].slice(0,4);
 const off=p.old?Math.round(100-p.price/p.old*100):0;let q=1;
 root.innerHTML=`<div class="gal"><div class="thumbs">${imgs.map((i,k)=>`<button class="${k?'':'on'}" data-i="${i}"><img src="../assets/products/${i}.webp" alt=""></button>`).join('')}</div>
 <div class="mainimg">${p.badge?`<span class="tag">${p.badge}</span>`:''}<img id="big" src="../assets/products/${p.img}.webp" alt="${esc(p.name)}"></div></div>
 <div class="card" style="display:grid;gap:13px;align-content:start"><div class="crumb"><a href="index.html">Home</a> › <a href="shop.html?category=${encodeURIComponent(p.cat)}">${esc(p.cat)}</a> › <b>${esc(p.name)}</b></div>
 <h1 style="font-size:28px">${esc(p.name)} <span class="pill info">✔ Verified</span></h1><div class="star">${'★'.repeat(Math.round(p.rating))} <b>${p.rating}</b> <span class="m">(${p.reviews} reviews)</span></div>
 <div><span class="price" style="font-size:30px">${tk(p.price)}</span>${p.old?`<span class="old">${tk(p.old)}</span> <span class="pill bad">${off}% OFF</span>`:''}</div>
 <p style="color:var(--muted)">${esc(p.desc)}</p><div class="feat">${p.feat.map(f=>`<span>✓ ${esc(f)}</span>`).join('')}</div>
 <div class="bar"><div class="qty"><button id="m">−</button><span id="q">1</span><button id="pl">+</button></div><button class="btn p" id="addd" style="flex:1" ${p.stock?'':'disabled'}>🛒 Add to Cart</button><button class="btn" id="buy" ${p.stock?'':'disabled'}>Buy Now</button><button class="btn heart-d" id="hd">${wish().includes(p.id)?'♥':'♡'}</button></div>
 <div class="bar" style="color:var(--muted);font-size:12px"><span>🔒 Secure Payment</span><span>🚚 Campus Delivery</span><span>💬 24/7 Support</span><span>↩ 7-day returns</span></div>
 <div class="card" style="display:flex;gap:12px;align-items:center;padding:12px"><span class="av">${esc(p.seller[0])}</span><div class="grow" style="flex:1"><b>${esc(p.seller)}</b><small class="m" style="display:block">Trusted seller · ★ 4.8</small></div><a class="btn sm" href="buyer-messages.html">Message</a></div></div>`;
 $$('.thumbs button').forEach(b=>b.onclick=()=>{$$('.thumbs button').forEach(x=>x.classList.remove('on'));b.classList.add('on');$('#big').src='../assets/products/'+b.dataset.i+'.webp'});
 $('#m').onclick=()=>$('#q').textContent=q=Math.max(1,q-1);$('#pl').onclick=()=>$('#q').textContent=++q;
 $('#addd').onclick=()=>addCart(p.id,q);$('#buy').onclick=()=>{addCart(p.id,q);location.href='checkout.html'};$('#hd').onclick=e=>{toggleWish(p.id);e.target.textContent=wish().includes(p.id)?'♥':'♡'};
 const tabs={Description:`<h3>Product Description</h3><p style="margin-top:8px;color:var(--muted)">${esc(p.desc)} Listed by ${esc(p.seller)} for the Uttara University community, with safe campus handover available.</p>`,Specifications:`<h3>Specifications</h3><div class="g2" style="margin-top:10px">${Object.entries(p.spec).map(([k,v])=>`<div class="line"><span class="m">${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>`,Reviews:`<h3>Reviews (${p.reviews})</h3>${[['Nusrat Jahan',5,'Exactly as described. Smooth campus handover.'],['Samiul Islam',4,'Good value for the price. Fast reply from the seller.']].map(r=>`<div class="li"><span class="av">${r[0][0]}</span><div><b>${r[0]}</b> <span class="star">${'★'.repeat(r[1])}</span><small>${r[2]}</small></div></div>`).join('')}`,'Q&A':`<h3>Questions &amp; Answers</h3><div class="li"><span class="av">?</span><div><b>Can we meet on campus?</b><small>Yes — handover at the library gate or Sector 12 campus.</small></div></div>`};
 $('#ptabs').innerHTML=Object.keys(tabs).map((k,i)=>`<button class="tab ${i?'':'on'}">${k}</button>`).join('');
 const show=k=>$('#pbody').innerHTML=tabs[k];show('Description');$$('#ptabs .tab').forEach(b=>b.onclick=()=>{$$('#ptabs .tab').forEach(x=>x.classList.remove('on'));b.classList.add('on');show(b.textContent)});
 const r=$('#related');r.dataset.cat=p.cat;r.dataset.exclude=p.id;r.dataset.limit=4;if(UC.products.filter(x=>x.cat===p.cat&&x.id!==p.id).length<2){delete r.dataset.cat}}
/* cart / checkout */
function cartPage(){const box=$('#cart-items'),sum=$('#summary');if(!box&&!sum)return;
 function draw(){const c=cart(),ids=Object.keys(c).filter(P);const sub=ids.reduce((a,i)=>a+P(i).price*c[i],0),ship=ids.length?(sub>5000?0:60):0,tot=sub+ship;
  if(box)box.innerHTML=ids.length?ids.map(i=>{const p=P(i);return `<div class="li" data-id="${i}"><img src="../assets/products/${p.img}.webp" alt="" style="width:84px;height:64px;object-fit:cover;border-radius:12px"><div class="grow"><b>${esc(p.name)}</b><small>${esc(p.cat)} · by ${esc(p.seller)}</small><b class="price" style="font-size:15px">${tk(p.price)}</b></div><div class="qty"><button data-d="-1">−</button><span>${c[i]}</span><button data-d="1">+</button></div><b style="min-width:90px;text-align:right">${tk(p.price*c[i])}</b><button class="btn d sm" data-rm>✕</button></div>`}).join(''):'<div class="empty"><div style="font-size:48px">🛍️</div><h3>Your cart is empty</h3><p style="margin:6px 0 14px">Discover great deals from your campus community.</p><a class="btn p" href="shop.html">Start Shopping →</a></div>';
  if(sum)sum.innerHTML=`<div class="line"><span>Subtotal</span><b>${tk(sub)}</b></div><div class="line"><span>Campus delivery</span><b>${ship?tk(ship):'Free'}</b></div><div class="line t"><span>Total</span><span>${tk(tot)}</span></div>`;
  $$('[data-need-items]').forEach(b=>b.hidden=!ids.length)}
 draw();document.addEventListener('click',e=>{const r=e.target.closest('.li[data-id]');if(!r||!box)return;const c=cart(),id=r.dataset.id;
  if(e.target.dataset.d){c[id]=Math.max(1,c[id]+ +e.target.dataset.d)}else if(e.target.closest('[data-rm]')){delete c[id]}else return;store.set('uc-cart',c);badge();draw()});
 const f=$('#checkout-form');f?.addEventListener('submit',e=>{e.preventDefault();if(!Object.keys(cart()).length)return toast('Your cart is empty');if(!validate(f))return;const id='UC'+Math.floor(26000+Math.random()*900);store.set('uc-cart',{});badge();$('#ok-id').textContent='#'+id;$('#done').classList.add('on')})}
/* tables / filterable lists */
function lists(){$$('[data-list]').forEach(t=>{const items=()=>$$('[data-s]',t.tagName==='TABLE'?t.tBodies[0]:t).filter(x=>x.parentElement===(t.tagName==='TABLE'?t.tBodies[0]:t)),per=+t.dataset.page||8;let st='all',q='',pg=1,sel={};
 const pager=$(`[data-pager="${t.id}"]`),info=$(`[data-info="${t.id}"]`);
 function run(){const vis=items().filter(r=>(st==='all'||r.dataset.s===st)&&(!q||r.textContent.toLowerCase().includes(q))&&Object.entries(sel).every(([k,v])=>!v||r.textContent.includes(v)));const pages=Math.max(1,Math.ceil(vis.length/per));pg=Math.min(pg,pages);
  items().forEach(r=>r.hidden=true);vis.slice((pg-1)*per,pg*per).forEach(r=>r.hidden=false);
  if(info)info.textContent=vis.length?`Showing ${(pg-1)*per+1}–${Math.min(pg*per,vis.length)} of ${vis.length}`:'No results';
  if(pager)pager.innerHTML=pages>1?`<button ${pg<2?'disabled':''} data-p="${pg-1}">‹</button>${Array.from({length:pages},(_,i)=>`<button class="${i+1===pg?'on':''}" data-p="${i+1}">${i+1}</button>`).join('')}<button ${pg>=pages?'disabled':''} data-p="${pg+1}">›</button>`:''}
 $$(`.tabs[data-for="${t.id}"] .tab`).forEach(b=>b.onclick=()=>{$$(`.tabs[data-for="${t.id}"] .tab`).forEach(x=>x.classList.remove('on'));b.classList.add('on');st=b.dataset.f;pg=1;run()});
 $$(`input[data-q="${t.id}"]`).forEach(i=>i.addEventListener('input',()=>{q=i.value.trim().toLowerCase();pg=1;run()}));
 $$(`select[data-sel="${t.id}"]`).forEach(s=>s.addEventListener('change',()=>{sel[s.dataset.k]=s.value.startsWith('All')?'':s.value;pg=1;run()}));
 pager?.addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(b){pg=+b.dataset.p;run()}});run()})}
/* charts (inline SVG) */
function charts(){$$('[data-line]').forEach(el=>{const d=JSON.parse(el.dataset.line),L=JSON.parse(el.dataset.labels),C=['#0b5cf0','#12a150','#7c4dff'],W=640,H=240,m={l:40,r:12,t:14,b:26};
 const mx=Math.max(...d.flat())*1.1,x=i=>m.l+i*(W-m.l-m.r)/(L.length-1),y=v=>H-m.b-v/mx*(H-m.t-m.b);
 let s=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart">`;for(let i=0;i<=4;i++){const v=mx/4*i;s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="#dbe7fb" stroke-dasharray="3 4"/><text x="${m.l-6}" y="${y(v)+4}" text-anchor="end">${v>=1000?Math.round(v/1000)+'K':Math.round(v)}</text>`}
 L.forEach((l,i)=>{if(i%Math.ceil(L.length/7)===0)s+=`<text x="${x(i)}" y="${H-6}" text-anchor="${i===L.length-1?'end':'middle'}">${l}</text>`});
 d.forEach((a,k)=>{const pts=a.map((v,i)=>[x(i),y(v)]);const path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  if(k===0)s+=`<defs><linearGradient id="lg${el.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C[0]}" stop-opacity=".25"/><stop offset="1" stop-color="${C[0]}" stop-opacity="0"/></linearGradient></defs><path d="${path} L${x(a.length-1)} ${H-m.b} L${x(0)} ${H-m.b}Z" fill="url(#lg${el.id})"/>`;
  s+=`<path d="${path}" fill="none" stroke="${C[k]}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="stroke-dasharray:1;stroke-dashoffset:1;animation:dr 1.2s ${k*.2}s forwards"/>`;
  pts.forEach((p,i)=>s+=`<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="#fff" stroke="${C[k]}" stroke-width="2"><title>${L[i]}: ${a[i].toLocaleString()}</title></circle>`)});
 el.innerHTML=s+'</svg>'});
 $$('[data-donut]').forEach(el=>{const d=JSON.parse(el.dataset.donut),C=['#0b5cf0','#7c4dff','#12a150','#f59e0b'],tot=d.reduce((a,b)=>a+b[1],0);let a0=-Math.PI/2,s='<svg class="chart" viewBox="0 0 120 120" style="max-width:170px;margin:auto" role="img" aria-label="Donut chart">';
  d.forEach((v,i)=>{const a=v[1]/tot*Math.PI*2,r=46,x1=60+r*Math.cos(a0),y1=60+r*Math.sin(a0),x2=60+r*Math.cos(a0+a),y2=60+r*Math.sin(a0+a);s+=`<path d="M${x1} ${y1}A${r} ${r} 0 ${a>Math.PI?1:0} 1 ${x2} ${y2}" fill="none" stroke="${C[i]}" stroke-width="14"><title>${v[0]}: ${v[1]}</title></path>`;a0+=a});
  el.innerHTML=s+`<text x="60" y="58" text-anchor="middle" style="font-size:9px">${el.dataset.label||'Total'}</text><text x="60" y="73" text-anchor="middle" style="font-size:15px;font-weight:800;fill:var(--ink)">${(+el.dataset.total||tot).toLocaleString()}</text></svg>`+`<div class="legend" style="justify-content:center;margin-top:8px">${d.map((v,i)=>`<span><i style="background:${C[i]}"></i>${v[0]} ${Math.round(v[1]/tot*100)}%</span>`).join('')}</div>`});
 $$('[data-spark]').forEach(el=>{const d=el.dataset.spark.split(',').map(Number),mx=Math.max(...d),mn=Math.min(...d);el.innerHTML=`<svg viewBox="0 0 80 28" width="80" height="28"><path d="${d.map((v,i)=>(i?'L':'M')+(i*80/(d.length-1)).toFixed(1)+' '+(26-(v-mn)/(mx-mn||1)*22).toFixed(1)).join(' ')}" fill="none" stroke="#2f86ff" stroke-width="2" stroke-linecap="round"/></svg>`})}
/* validation (forms) */
function validate(f){let ok=true;$$('[data-v]',f).forEach(i=>{const v=i.type==='checkbox'?(i.checked?'1':''):i.value.trim(),k=i.dataset.v,w=i.closest('.f,.chk');let m='';
 if(!v&&i.required)m='This field is required';else if(k==='email'&&!/^\S+@\S+\.\S+$/.test(v))m='Enter a valid email';else if(k==='uni'&&!/@.*\.(edu|ac)\.|uttara|edu/i.test(v))m='Use your university email';else if(k==='pw'&&v.length<8)m='At least 8 characters';else if(k==='chk'&&!i.checked)m='Please accept to continue';else if(k==='match'&&v!==$(i.dataset.m,f).value)m='Passwords do not match';else if(k==='phone'&&!/^(\+?88)?01\d{9}$/.test(v.replace(/[\s-]/g,'')))m='Enter a valid BD mobile number';
 w.classList.toggle('bad',!!m);let e=$('.err',w);if(!e){e=document.createElement('div');e.className='err';w.append(e)}e.textContent=m;if(m)ok=false});if(!ok)toast('Please fix the highlighted fields');return ok}
function forms(){
 $('#clear-wish')?.addEventListener('click',()=>{store.set('uc-wish',[]);$('#wish-grid').innerHTML='<div class="empty" style="grid-column:1/-1"><h3>Your wishlist is empty</h3><a class="btn p" href="shop.html" style="margin-top:10px">Browse products</a></div>';$$('.wish-n').forEach(x=>x.textContent=0);toast('Wishlist cleared')});
 $$('.pwd button').forEach(b=>b.onclick=()=>{const i=b.previousElementSibling;i.type=i.type==='password'?'text':'password'});
 $$('.seg[data-role] button').forEach(b=>b.onclick=()=>{$$('button',b.parentElement).forEach(x=>x.classList.remove('on'));b.classList.add('on');b.parentElement.dataset.role=b.dataset.r});
 $$('form[data-auth]').forEach(f=>f.addEventListener('submit',async e=>{e.preventDefault();if(!validate(f))return;
  const email=$('[name=email]',f).value.trim();
  const password=$('[name=password]',f)?.value||$('[name=pw]',f).value;
  const role=$('.seg[data-role]',f)?.dataset.role||f.dataset.role||'buyer';
  const isRegister=f.action.includes('register')||f.dataset.auth==='register';

  try {
    if (isRegister) {
      const name=$('[name=name]',f).value.trim();
      const data={name,email,password,role};
      if (role==='seller') {
        data.store_name=$('[name=store_name]',f)?.value||'';
        data.bio=$('[name=bio]',f)?.value||'';
        data.main_category_id=parseInt($('[name=main_category_id]',f).value)||2;
        await apiCall(UC_API.auth.registerSeller, data);
      } else {
        data.university_id=$('[name=university_id]',f)?.value||'';
        data.department=$('[name=department]',f)?.value||'';
        data.phone=$('[name=phone]',f)?.value||'';
        await apiCall(UC_API.auth.register, data);
      }
    } else {
      await apiCall(UC_API.auth.login, {email,password,role});
    }
    await checkAuth();
    toast('Welcome to UniComp!');
    setTimeout(()=>location.href=role==='seller'?'seller-dashboard.html':'buyer-dashboard.html',700);
  } catch (err) {
    // Error handled in apiCall
  }
}));
/* forgot password (demo flow: email -> code -> new password) */
(()=>{const root=$('#fp');if(!root)return;const role=new URLSearchParams(location.search).get('role')==='seller'?'seller':'buyer';
const go=$('#fp-go');if(role==='seller'){go.href='seller-login.html';go.textContent='Back to Seller Sign In →'}
let code='',email='',timer;const steps=$$('.steps li',root);
const show=n=>{$$('.fp-step',root).forEach(s=>s.hidden=+s.dataset.step!==n);steps.forEach(l=>{const k=+l.dataset.s;l.classList.toggle('on',k===n);l.classList.toggle('done',k<n)});if(n===4){$('.steps',root).hidden=true;$('#fp-back').hidden=true}};
const gen=()=>{code=String(Math.floor(100000+Math.random()*900000));$('#fp-demo').textContent=code};
const cool=()=>{const b=$('#fp-resend');let t=30;b.disabled=true;clearInterval(timer);timer=setInterval(()=>{t--;$('#fp-timer').textContent=t>0?'('+t+'s)':'';if(t<=0){clearInterval(timer);b.disabled=false}},1000);$('#fp-timer').textContent='(30s)'};
$('[data-fp="1"]').addEventListener('submit',e=>{e.preventDefault();const f=e.target;if(!validate(f))return;email=$('#fem').value.trim();$('#fp-to').textContent=email.replace(/^(.).*(@.*)$/,'$1•••$2');gen();show(2);cool();toast('Reset code sent (demo)');$('#otp input').focus()});
const ins=$$('#otp input');ins.forEach((x,i)=>{x.addEventListener('input',()=>{x.value=x.value.replace(/\D/g,'').slice(-1);$('#otp').classList.remove('bad');$('#otp-err').textContent='';if(x.value&&ins[i+1])ins[i+1].focus()});x.addEventListener('keydown',e=>{if(e.key==='Backspace'&&!x.value&&ins[i-1])ins[i-1].focus()});x.addEventListener('paste',e=>{const d=(e.clipboardData.getData('text')||'').replace(/\D/g,'').slice(0,6);if(!d)return;e.preventDefault();[...d].forEach((c,k)=>ins[k]&&(ins[k].value=c));ins[Math.min(d.length,5)].focus()})});
$('[data-fp="2"]').addEventListener('submit',e=>{e.preventDefault();const v=ins.map(x=>x.value).join('');if(v.length<6){$('#otp').classList.add('bad');$('#otp-err').textContent='Enter the 6-digit code';return}if(v!==code){$('#otp').classList.add('bad');$('#otp-err').textContent='That code is incorrect. Try again.';return}clearInterval(timer);show(3);$('#np').focus()});
$('#fp-resend').onclick=()=>{gen();ins.forEach(x=>x.value='');ins[0].focus();cool();toast('A new code has been sent (demo)')};
$('#np').addEventListener('input',e=>{const v=e.target.value;let s=0;if(v.length>=8)s++;if(/[A-Z]/.test(v)&&/[a-z]/.test(v))s++;if(/\d/.test(v))s++;if(/[^A-Za-z0-9]/.test(v))s++;if(!v)s=0;$('#meter').dataset.s=s;$('#meter-t').textContent=['','Weak','Fair','Good','Strong'][s]});
$('[data-fp="3"]').addEventListener('submit',e=>{e.preventDefault();if(!validate(e.target))return;show(4);toast('Password updated successfully')});
show(1)})();

 $$('form.demo').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();if(!validate(f))return;toast(f.dataset.msg||'Saved successfully');if(f.dataset.reset!=='no')f.reset()}));
 $$('[data-toast]').forEach(b=>b.addEventListener('click',e=>{if(b.tagName==='A'&&b.getAttribute('href')==='#')e.preventDefault();toast(b.dataset.toast)}));
 $$('[data-seg-theme] button').forEach(b=>b.onclick=()=>{$$('[data-seg-theme] button').forEach(x=>x.classList.remove('on'));b.classList.add('on');setTheme(b.dataset.t)});
 $$('[data-open]').forEach(b=>b.onclick=()=>$(b.dataset.open).classList.add('on'));$$('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).classList.remove('on'));
 $('#do-logout')?.addEventListener('click',async()=>{
  try {
    await UC_API.auth.logout();
  } catch {}
  try{localStorage.removeItem('uc-user')}catch(e){}
  toast('You have been logged out');
  setTimeout(()=>location.href='index.html',800)
});
 $$('[data-csv]').forEach(b=>b.onclick=()=>{const t=$(b.dataset.csv),rows=[...t.rows].filter(r=>!r.hidden).map(r=>[...r.cells].slice(0,-1).map(c=>'"'+c.textContent.trim().replace(/\s+/g,' ').replace(/"/g,'""')+'"').join(','));const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv'}));a.download=(b.dataset.name||'export')+'.csv';a.click();toast('Exported '+(rows.length-1)+' rows')});
 $$('[data-confirm]').forEach(b=>b.addEventListener('click',e=>{if(!confirm(b.dataset.confirm))e.preventDefault(),e.stopImmediatePropagation();else{const r=b.closest('tr,.pc,.card,.li');r&&r.remove();toast('Done')}}));
 const u=$('#chat-form');u?.addEventListener('submit',e=>{e.preventDefault();const i=$('input',u),v=i.value.trim();if(!v)return;const m=$('.msgs');m.insertAdjacentHTML('beforeend',`<div class="b me">${esc(v)}<small>Just now ✓✓</small></div>`);i.value='';m.scrollTop=m.scrollHeight;setTimeout(()=>{m.insertAdjacentHTML('beforeend','<div class="b">Thanks! We\'ll get back to you shortly.<small>Just now</small></div>');m.scrollTop=m.scrollHeight},900)});
 $$('.th').forEach(t=>t.onclick=()=>{$$('.th').forEach(x=>x.classList.remove('on'));t.classList.add('on');const h=$('.cm header b');if(h)h.textContent=$('b',t).textContent;$('.msgs').scrollTop=0})}
/* global */
function setTheme(t){if(t==='auto')t=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';document.documentElement.dataset.theme=t==='dark'?'dark':'light';store.set('uc-theme',$('[data-seg-theme] .on')?.dataset.t||t)}
function reveal(){const io='IntersectionObserver'in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.06}):null;$$('.reveal:not(.in)').forEach(e=>io?io.observe(e):e.classList.add('in'))}
document.addEventListener('DOMContentLoaded',async()=>{
 const th=store.get('uc-theme','light');if(th!=='light')setTheme(th);$$('[data-seg-theme] button').forEach(b=>b.classList.toggle('on',b.dataset.t===th));
 await checkAuth();
 const u=store.get('uc-user');if(u)$$('.me-name').forEach(e=>e.textContent=u.name);
 // Also fetch user from API if logged in
 if (useApiCart) {
   try {
     const userData = await UC_API.auth.me();
     if (userData?.user?.name) {
       $$('.me-name').forEach(e=>e.textContent=userData.user.name);
     }
   } catch {}
 }
 $('.burger')?.addEventListener('click',()=>$('.nav').classList.toggle('on'));
 $$('.global-search').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();const q=$('input',f).value.trim();location.href='shop.html'+(q?'?q='+encodeURIComponent(q):'')}));
 $$('.wish-n').forEach(e=>e.textContent=wish().length);
 $$('.blk').forEach(e=>e.classList.add('reveal'));$$('.kpi,.card,.sec').forEach(e=>e.classList.add('reveal'));
 cardEvents();renderGrids();shop();detail();renderGrids();cartPage();lists();charts();forms();badge();reveal()});
const st=document.createElement('style');st.textContent='@keyframes dr{to{stroke-dashoffset:0}}[hidden]{display:none!important}';document.head.append(st);
})();
