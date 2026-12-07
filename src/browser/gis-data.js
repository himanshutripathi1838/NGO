function gisDownload(name, blob) {
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
let workbookLoader;
function loadWorkbookLibrary(){
  if(!workbookLoader) workbookLoader=new Promise((resolve,reject)=>{
    const script=document.createElement("script");script.src="/vendor/exceljs/exceljs.min.js";
    script.onload=()=>resolve(window.ExcelJS);script.onerror=()=>{
      workbookLoader=null;script.remove();reject(Error("Excel export could not load. Please retry."));
    };document.head.append(script);
  });
  return workbookLoader;
}
async function exportGisRows(title,headers,rows,format){
  if(gisScreen?.demo)title="demo-"+title;
  if(format==="xlsx"){
    const {Workbook}=await loadWorkbookLibrary(),book=new Workbook();
    const sheet=book.addWorksheet("GIS");sheet.addRow(headers);sheet.addRows(rows);
    sheet.getRow(1).font={bold:true};
    gisDownload(title+".xlsx",new Blob([await book.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  }else{
    const safe=value=>{
      let s=String(value??"");if(typeof value==="string" && /^\s*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    gisDownload(title+".csv",new Blob(["\uFEFF"+[headers,...rows].map(r=>r.map(safe).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  }
}
const gisExportButtons='<button class="secondary" data-file="csv">CSV</button><button class="secondary" data-file="xlsx">Excel</button>';
function bindGisExport(root,name,headers,rows){
  root.querySelectorAll("[data-file]").forEach(b=>b.onclick=async()=>{
    try{await exportGisRows(name,headers,rows,b.dataset.file)}catch(error){toast(error.message)}
  });
}
function plotRegister(body,s){
  const {items,thresholds}=s.data;
  const filters=s.filters??={};
  const select=(key,title,values)=>`<label>${title}<select data-filter="${key}"><option value="">All</option>${[...new Set(values)].sort().map(v=>`<option ${filters[key]===v?"selected":""}>${esc(v)}</option>`).join("")}</select></label>`;
  body.innerHTML=`<div class="gis-list-head"><h2>${gisTabs[s.tab]}</h2><div>${gisExportButtons}</div></div>
    <div class="gis-controls"><label>Farmer or plot<input type="search" value="${esc(s.search)}"></label>
    ${select("crop","Crop",items.flatMap(r=>r.crops))}${select("village","Village",items.map(r=>r.village))}
    ${select("band","Health",["Healthy","Moderate","Low","Awaiting reading"])}</div><div class="gis-results"></div>`;
  function draw(){
    const filtered=items.filter(r=>(!filters.crop||r.crops.includes(filters.crop))&&(!filters.village||r.village===filters.village)&&
      (!filters.band||plotBand(r.score,thresholds)[1]===filters.band)&&(r.name+" "+r.id).toLowerCase().includes(s.search.toLowerCase()));
    const pages=Math.max(1,Math.ceil(filtered.length/20));s.page=Math.min(s.page,pages-1);
    const flags=r=>[r.lowHealth?"Low health":"",r.inactive?"No recent activity":""].filter(Boolean).join(", ");
    const headers=["Farmer","Plot","Village","District","State","Crops","Acres","Score","Observation date","Alerts"];
    bindGisExport(body,s.tab,headers,filtered.map(r=>[r.name,r.id,r.village,r.district,r.state,r.crops.join(", "),r.acres,r.score,r.date,flags(r)]));
    const results=body.querySelector(".gis-results");
    results.innerHTML=filtered.length?`<table class="gis-table"><thead><tr>${["Farmer / plot","Village","Crops","Health","Alerts"].map(v=>"<th>"+v+"</th>").join("")}</tr></thead><tbody>${filtered.slice(s.page*20,s.page*20+20).map((r,i)=>`<tr><th><button class="gis-link" data-open-plot="${i}">${esc(r.name)} →</button><small>${esc(r.id)}</small></th><td data-label="Village">${esc(r.village)}</td><td data-label="Crops">${esc(r.crops.join(", "))||"—"}</td><td data-label="Health">${gisHealth(r.score)}</td><td data-label="Alerts">${flags(r)||"None"}</td></tr>`).join("")}</tbody></table>`:"<p>No matching plots.</p>";
    if(!items.length && s.demo && s.tab==="plots" && state.user.role===4)
      results.insertAdjacentHTML("beforeend",demoPlotSetup(state.user.id));
    if(pages>1)results.insertAdjacentHTML("beforeend",`<div class="gis-pager"><button data-step="-1" ${!s.page?"disabled":""}>Previous</button><span>Page ${s.page+1} of ${pages}</span><button data-step="1" ${s.page===pages-1?"disabled":""}>Next</button></div>`);
    results.querySelectorAll("[data-step]").forEach(b=>b.onclick=()=>{s.page+=Number(b.dataset.step);draw()});
    results.querySelectorAll("[data-open-plot]").forEach(b=>b.onclick=()=>{
      const row=filtered[s.page*20+Number(b.dataset.openPlot)];s.farmer=row.farmerId;s.plot=row.id;s.data=null;mountGis();
    });
  }
  body.querySelector("input").oninput=e=>{s.search=e.target.value;s.page=0;draw()};
  body.querySelectorAll("select").forEach(el=>el.onchange=()=>{filters[el.dataset.filter]=el.value;s.page=0;draw()});
  draw();
}
function mountGisImport(body){
  body.innerHTML=`<h2>Import farm data</h2><form><label>CSV files<input type="file" accept=".csv,text/csv" multiple required></label>
    <p>Select farmers.csv and plots.csv together. You can also include seasons.csv, activities.csv and health.csv.</p>
    <button class="primary" type="submit">Import records</button><p role="status"></p></form>`;
  body.querySelector("form").onsubmit=async e=>{
    e.preventDefault();const form=e.currentTarget,status=form.querySelector('[role=status]'),button=form.querySelector("button");
    button.disabled=true;status.textContent="Importing…";
    try{
      const files={};
      for(const f of form.querySelector("input").files){
        const key=f.name.toLowerCase().replace(/\.csv$/,"");
        if(!["farmers","plots","seasons","activities","health"].includes(key)||key in files)throw Error("Unexpected or duplicate file: "+f.name);
        files[key]=await f.text();
      }
      const counts=await api("gis/import","POST",{files});
      status.textContent=Object.entries(counts).map(([k,v])=>k+": "+v).join(" · ")+" processed.";
    }catch(error){status.textContent=error.message}finally{button.disabled=false}
  };
}
