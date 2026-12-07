let farmMap;
function closeFarmMap() {
  if (farmMap) farmMap.remove();
  farmMap = null;
}
function plotBand(score, thresholds) {
  if (score == null) return ["#637786","Awaiting reading"];
  if (score < thresholds.low) return ["#b63736","Low"];
  if (score < thresholds.healthy) return ["#cfa01e","Moderate"];
  return ["#187544","Healthy"];
}

function healthTrend(readings) {
  if (!readings.length) return "<p>No health readings recorded.</p>";
  const start = Date.parse(readings[0].date), end = Date.parse(readings.at(-1).date);
  const points = readings.map(r => ({
    x: end===start ? 160 : 10+300*(Date.parse(r.date)-start)/(end-start),
    y: 88-0.76*r.score
  }));
  const last=points.at(-1);
  return `<svg class="farm-trend" viewBox="0 0 320 100" role="img" aria-label="Health score over time, on a scale of zero to one hundred">
    <path d="M10 12 H310 M10 50 H310 M10 88 H310" stroke="#dbe7df" fill="none"/>
    <polyline fill="none" stroke="#16744b" stroke-width="3" points="${points.map(p=>p.x+","+p.y).join(" ")}"/>
    <circle cx="${last.x}" cy="${last.y}" r="4" fill="#10492d"/></svg>
    <details><summary>Readings (${readings.length})</summary><ul>${readings.slice().reverse().map(r=>`<li>${esc(r.date)} Â· ${gisHealth(r.score)}</li>`).join("")}</ul></details>`;
}

function renderFarmPlots(body, screen) {
  closeFarmMap();
  const {profile,plots,thresholds}=screen.data;
  const farmer=node(profile.id);
  body.innerHTML=`<header class="gis-list-head"><div><h2>${esc(profile.name)}</h2><p>${[profile.village,farmer?.code].filter(Boolean).map(esc).join(" Â· ")}</p></div>
    <button class="secondary" data-crop-diary>Open crop diary</button></header>`;
  body.querySelector("[data-crop-diary]").onclick=()=>{
    current=profile.id;view="overview";query="";crop="";season="";render();
  };
  if(!plots.length){
    body.insertAdjacentHTML("beforeend",screen.data.demo?demoPlotSetup(profile.id):"<p>No GIS plots linked to this farmer yet.</p>");
    return;
  }
  const index=Math.max(0,plots.findIndex(p=>p.id===screen.plot)),plot=plots[index];
  screen.plot=plot.id;
  const latest=plot.readings.at(-1),[color,band]=plotBand(latest?.score,thresholds);
  body.insertAdjacentHTML("beforeend",`<label class="farm-picker">Farm plot<select>${plots.map((p,i)=>`<option value="${i}" ${i===index?"selected":""}>${esc(screen.data.demo ? "Demo Farm "+(i+1)+" · "+(p.seasons[0]?.name||"Plot") : p.id)} Â· ${fmt(p.areaAcres)} acres</option>`).join("")}</select></label>
    <p>${[plot.village,plot.district,plot.state].filter(Boolean).map(esc).join(" Â· ")}</p>
    <div class="farm-map" aria-label="Farm boundaries, coloured by latest health score"></div>
    <p class="farm-score" style="--band:${color}">${band} Â· ${gisHealth(latest?.score)}${latest?" Â· "+esc(latest.date):""}</p>
    <p>Plot alerts: ${[latest?.score<thresholds.low?"Low health score":"",plot.inactive?`No recorded activity in the last ${thresholds.inactivityDays} days`:""].filter(Boolean).join(" Â· ")||"None"}</p>
    <div class="farm-sections"><section><h3>Crop seasons</h3>${plot.seasons.map(c=>`<p><b>${esc(c.name)}</b> Â· ${esc(c.season)}<br>Sown ${esc(c.sown)}${c.harvest?" Â· Expected harvest "+esc(c.harvest):""}</p>`).join("")||"<p>No crop seasons recorded.</p>"}</section>
    <section><h3>Activity timeline</h3>${plot.activities.map(a=>`<p><b>${esc(a.kind)}</b> Â· ${esc(a.date)}${a.notes?"<br>"+esc(a.notes):""}</p>`).join("")||"<p>No activities recorded.</p>"}</section>
    <section><h3>Health history</h3>${healthTrend(plot.readings)}</section></div>`);
  function select(i){screen.plot=plots[i].id;renderFarmPlots(body,screen)}
  body.querySelector("select").onchange=e=>select(Number(e.target.value));
  const target=body.querySelector(".farm-map");
  if(!window.L){target.textContent="Plot map is unavailable.";return}
  if(screen.data.demo){mountDemoFarmMap(body,screen,plots,index);return}
  farmMap=L.map(target,{maxZoom:20,scrollWheelZoom:false,attributionControl:false});
  L.control.scale({imperial:false}).addTo(farmMap);
  plots.forEach((p,i)=>{
    const layer=L.geoJSON(p.geometry,{style:{
      color:i===index?"#19382e":"#637368",weight:i===index?3:1,
      fillColor:plotBand(p.readings.at(-1)?.score,thresholds)[0],fillOpacity:0.77
    }}).addTo(farmMap);
    layer.on("click",()=>{if(i!==index)select(i)});
    if(i===index)farmMap.fitBounds(layer.getBounds(),{padding:[22,22],maxZoom:18});
  });
}

function demoPlotSetup(farmerId) {
  return '<div class="empty"><p>Add sample plots to explore crop health, satellite maps and analysis layers.</p><button type="button" class="primary" data-create-demo="'+esc(farmerId)+'">Create demo plots</button></div>';
}
