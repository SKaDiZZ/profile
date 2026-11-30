import{n as e,t}from"./sound.BhDcCgqQ.js";var n=JSON.parse(document.getElementById(`detail-data`).textContent),r=document.getElementById(`detail`),i=document.getElementById(`detail-body`),a=document.getElementById(`detail-kicker`),o=document.getElementById(`detail-close`),s=null,c=null,l=e=>e.replace(/[&<>"]/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`})[e]),u=e=>`<ul>${e.map(e=>`<li>${l(e)}</li>`).join(``)}</ul>`,d=e=>`<p class="chips">${e.map(e=>`<span class="chip">${l(e)}</span>`).join(``)}</p>`,f=(e,t)=>`<div class="d-nav"><button class="btn" type="button" data-step="-1" ${e<=0?`disabled`:``}>Previous</button><button class="btn" type="button" data-step="1" ${e>=t-1?`disabled`:``}>Next</button></div>`,p=()=>{let n=e.track;return`
      <h2 id="detail-title">Jukebox</h2>
      <p class="d-lead">Pick the background music for the loft.</p>
      <ol class="tracks">${t.map((t,r)=>`
        <li>
          <button class="track${r===n&&e.enabled?` is-playing`:``}" type="button" data-track="${r}" aria-pressed="${r===n&&e.enabled}">
            <span class="mono track-no">${String(r+1).padStart(2,`0`)}</span>
            <span class="track-main"><span class="track-title">${l(t.title)}</span><span class="mono muted">${l(t.mood)}</span></span>
            <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
          </button>
          <p class="mono muted track-credit"><a class="link" href="${l(t.source)}" target="_blank" rel="noopener">${l(t.artist)}</a> · <a class="link" href="${l(t.licenseUrl)}" target="_blank" rel="noopener">${l(t.license)}</a></p>
        </li>`).join(``)}</ol>
      <div class="d-nav">
        <button class="btn" type="button" data-juke="off" ${e.enabled?``:`disabled`}>Stop the music</button>
        <span class="mono muted">${e.enabled?`Playing`:`Sound is off: pick a track to start`}</span>
      </div>`},m=e=>{if(c=e,e.kind===`jukebox`)return a.textContent=`Jukebox · next to the desk`,i.innerHTML=p(),!0;if(e.kind===`project`){let t=n.projects[e.id];if(!t)return!1;a.textContent=`Shelf · ${t.client.split(` · `)[0]}`,i.innerHTML=`
        <h2 id="detail-title">${l(t.name)}</h2>
        <p class="d-sub">${l(t.role)} · ${l(t.years)}</p>
        <p class="d-lead">${l(t.summary)}</p>
        ${u(t.points)}
        ${d(t.stack)}
        ${t.url?`<p><a class="btn" href="${l(t.url)}" target="_blank" rel="noopener">Visit ${l(new URL(t.url).hostname)}</a></p>`:``}`}else if(e.kind===`origin`){let t=n.origin[e.index];if(!t)return!1;a.textContent=`Gallery · ${e.index+1} of ${n.origin.length}`,i.innerHTML=`
        ${t.image?`<img class="d-img" src="${l(t.image)}" alt="${l(t.alt??``)}" />`:``}
        <h2 id="detail-title">${l(t.year)}</h2>
        <p class="d-sub">${l(t.title)}</p>
        ${t.note?`<p class="d-lead">${l(t.note)}</p>`:``}
        ${f(e.index,n.origin.length)}`}else if(e.kind===`photo`){let t=n.photos[e.index];if(!t)return!1;a.textContent=`Shelf · photo ${e.index+1} of ${n.photos.length}`,i.innerHTML=`
        <img class="d-img d-photo" src="${l(t.src)}" alt="${l(t.alt)}" />
        <h2 id="detail-title">${l(t.caption)}</h2>
        <p class="d-sub">WeOwn · 2019 – 2023</p>
        ${f(e.index,n.photos.length)}`}else{let t=n.career[e.index];if(!t)return!1;a.textContent=`Stairs · step ${e.index+1} of ${n.career.length}`,i.innerHTML=`
        <h2 id="detail-title">${l(t.company)}</h2>
        <p class="d-sub">${l(t.role)} · ${l(t.start)} – ${l(t.end)}</p>
        <p class="mono muted">${l(t.type)} · ${l(t.place)}</p>
        ${u(t.points)}
        ${f(e.index,n.career.length)}`}return!0},h=e=>{m(e)&&(r.hidden&&(s=document.activeElement),r.hidden=!1,r.focus({preventScroll:!0}))},g=()=>{r.hidden||(r.hidden=!0,c=null,s instanceof HTMLElement&&s.focus({preventScroll:!0}))};window.addEventListener(`detail:open`,e=>h(e.detail)),e.onChange(()=>{c?.kind===`jukebox`&&!r.hidden&&m(c)}),o.addEventListener(`click`,g),document.addEventListener(`keydown`,e=>{e.key===`Escape`&&g()}),i.addEventListener(`click`,async t=>{let n=t.target.closest(`[data-track]`);if(n){await e.setTrack(Number(n.dataset.track)),e.click(),c?.kind===`jukebox`&&m(c),i.querySelector(`[data-track="${n.dataset.track}"]`)?.focus();return}if(t.target.closest(`[data-juke='off']`)){await e.set(!1),c?.kind===`jukebox`&&m(c);return}let r=t.target.closest(`[data-step]`);r&&c&&c.kind!==`project`&&c.kind!==`jukebox`&&(e.click(),h({...c,index:c.index+Number(r.dataset.step)}))});