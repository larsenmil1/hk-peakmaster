// HK Peakmaster data collector.
// Builds everything the dashboard shows from peakmaster.top, Open-Meteo and the Hong Kong Observatory.
// Runs in a page on peakmaster.top (the daily refresh) or in the installed desktop app (the Refresh button).
// get(url) must resolve the parsed JSON reply for url.
var PM_CONFIG={
 api:'https://peakmaster.top:9443',
 crew:[{k:'L',id:17831512,c:'#d6127e'},{k:'S',id:18434187,c:'#1f6fb2'},{k:'V',id:28471176,c:'#2f7d4a'},{k:'D',id:29358130,c:'#7a4cc2'}],
 areas:[["HK Island",22.262,114.19,450],["Kowloon ridge",22.35,114.21,550],["Sai Kung",22.38,114.33,400],["Tai Mo Shan & Shing Mun",22.41,114.125,800],["Pat Sin Leng & North",22.49,114.21,550],["Tuen Mun & Yuen Long",22.43,114.02,500],["Lantau & islands",22.255,113.93,800]]
};
async function pmCollect(get,step){
 step=step||function(){};
 const API=PM_CONFIG.api,arr=x=>Array.isArray(x)?x:(x&&Array.isArray(x.data)?x.data:[]);
 const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const isoOf=s=>{const d=new Date(s);return isNaN(d)?null:new Date(d.getTime()+8*3600e3).toISOString().slice(0,10)};// HK date
 const short=iso=>{const [y,m,d]=iso.split('-');return `${+d} ${MON[+m-1]}`};
 const pool=async(tasks,n)=>{const out=new Array(tasks.length);let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<tasks.length){const k=i++;out[k]=await tasks[k]()}}));return out};
 const R=a=>+(a.peakmaster_round||0),nm=a=>`${a.first_name||''} ${a.last_name||''}`.replace(/\s+/g,' ').trim();

 step('Reading peaks');
 const [p1,p2]=await Promise.all([get(API+'/peaks?zone_id=1'),get(API+'/peaks?zone_id=57')]);
 const P=[],used=new Set(),site={W:{},'2':{}};
 const add=(list,z)=>arr(list).slice().sort((a,b)=>a.name.localeCompare(b.name)).forEach(p=>{
  const d=String(p.area||'').replace(/^[^A-Za-z]*/,'').replace(/ District$/,'');let n=p.name;
  if(used.has(n))n=`${p.name} (${d})`;if(used.has(n))n=`${p.name} (${p.id})`;used.add(n);
  if(site[z][p.name]===undefined)site[z][p.name]=p.id;
  P.push({sid:p.id,n,d,e:+p.elevation,la:+(+p.latitude).toFixed(5),lo:+(+p.longitude).toFixed(5),a:+p.nb_ascents||0,z})});
 add(p1,'W');add(p2,'2');
 if(P.length<50)throw new Error('Peakmaster returned too few peaks');

 step('Reading leaderboards');
 const [l1,l2,l3]=await Promise.all([1,57,105].map(z=>get(API+'/leaderboard/'+z)));
 const lbs={W:arr(l1),'2':arr(l2),C:arr(l3)};
 const LBH={},HIST={},LBS={};
 for(const z of Object.keys(lbs)){const lb=lbs[z],h={},hs={};
  lb.forEach(a=>{if(R(a)>=1){const k=R(a)+'-'+a.score;h[k]=(h[k]||0)+1}const b=Math.floor(a.score/10)*10;hs[b]=(hs[b]||0)+1});
  LBH[z]=h;HIST[z]=hs;const top=lb.slice().sort((a,b)=>R(b)-R(a)||b.score-a.score)[0]||{};
  LBS[z]={n:lb.length,ge1:lb.filter(a=>R(a)>=1).length,ge2:lb.filter(a=>R(a)>=2).length,ge3:lb.filter(a=>R(a)>=3).length,rec:[nm(top),R(top)]}}
 const nW=P.filter(p=>p.z==='W').length,n2=P.length-nW;
 LBS.W.near=lbs.W.filter(a=>a.score>=nW-5).length;LBS['2'].near=lbs['2'].filter(a=>a.score>=n2-5).length;
 LBS['2'].under20=lbs['2'].filter(a=>R(a)===0&&a.score<20).length;
 const WLB=lbs.W.slice(0,60).map(a=>[nm(a),a.score,R(a)]);
 const MV=lbs.W.filter(a=>a.diff_score>0).sort((a,b)=>b.diff_score-a.diff_score).slice(0,8).map(a=>[nm(a),a.score,a.diff_score,a.diff_rank]);

 step('Reading activity and news');
 const [nba,feed,e1,e2]=await Promise.all([get(API+'/zones/1/nbathletes'),get(API+'/activityfeed?zone_id=1&view=latest'),
  get(API+'/zones/1/events?page=index&number_of_days=8&version=v2&lang=en'),get(API+'/zones/57/events?page=index&number_of_days=8&version=v2&lang=en')]);
 const FA=arr(feed),FEED=FA.map(f=>String(f.peaks||'').split(', ').filter(Boolean));
 const WEEK=[],seenN=new Set(),push=r=>{const k=r.join('|');if(!seenN.has(k)){seenN.add(k);WEEK.push(r)}};
 const zn={1:'HK Wolfgang',57:'Hong Kong II'};
 [[1,e1],[57,e2]].forEach(([z,ev])=>arr(ev).forEach(e=>{let x={};try{x=JSON.parse(e.event_details||'{}')}catch(_){}
  const d=isoOf(e.event_date);if(!d)return;const dd=short(d),who=`${e.athlete_first_name||''} ${e.athlete_last_name||''}`.replace(/\s+/g,' ').trim(),pk=e.peak_name||'';
  const t=e.event_type,n=x.score_after??e.score_after;
  if((t==='total_ascents_athlete_milestone'||t==='peak_athlete_milestone')&&pk&&n)push([dd,`${who} has climbed ${pk} `,`${Number(n).toLocaleString('en-GB')} times`,'']);
  else if(t==='peak_climbs_milestone'&&pk&&x.nb_climbs)push([dd,`${pk} passes `,`${Number(x.nb_climbs).toLocaleString('en-GB')} ascents`,who?`, and ${who} made it happen`:'']);
  else if(t==='athlete_new'&&who)push([dd,'Welcome to new joiner ',who,'']);
  else if(t==='peak_leaderboard_won_crown'&&pk)push([dd,`${who} `,'takes the crown',` of ${pk}`]);
  else if(t==='peak_leaderboard_rank_change'&&pk&&x.rank_after)push([dd,`${who} moves up to `,`#${x.rank_after}`,` on ${pk}`]);
  else if(t==='zone_leaderboard_rank_change'&&x.rank_after)push([dd,`${who} climbs to `,`#${x.rank_after}`,` in ${zn[z]}${x.score_after?` with ${x.score_after} peaks`:''}`]);
 }));
 FA.filter(f=>f.nb_peaks>=4).slice(0,3).forEach(f=>{const ps=String(f.peaks).split(', ');push([String(f.shortdate||'').replace(/^(\w+) 0?(\d+)$/,'$2 $1'),`${nm(f)} bags `,`${f.nb_peaks} peaks in one outing`,`: ${ps[0]} to ${ps[ps.length-1]}`])});
 MV.slice(0,3).forEach(m=>push(['This week',`${m[0]} adds `,`${m[2]} peaks`,m[3]>0?` and jumps ${m[3]} places`:'']));

 step('Reading the crew');
 const crewLb=id=>{const f=z=>lbs[z].find(a=>a.athlete_id===id);return {w:f('W'),h:f('2'),c:f('C')}};
 const cr=await pool(PM_CONFIG.crew.flatMap(m=>[1,57].flatMap(z=>[()=>get(`${API}/athletes/${m.id}/peaks?zone_id=${z}`),()=>get(`${API}/athletes/${m.id}/activities?zone_id=${z}`)])),6);
 const CL={},CREW=[];
 PM_CONFIG.crew.forEach((m,j)=>{const cnt={},rk={},acts=[];
  [0,1].forEach(q=>{const z=q?'2':'W';arr(cr[j*4+q*2]).forEach(p=>{cnt[p.id]=+p.total||0;rk[p.id]=+p.athlete_rank||0});
   arr(cr[j*4+q*2+1]).forEach(a=>{const d=isoOf(a.reached_at);if(d)acts.push([d,String(a.peaks||''),z])})});
  acts.forEach(([d,ps,z])=>ps.split(', ').forEach(n=>{const sid=site[z][n];if(sid===undefined)return;const c=CL[sid];if(!c||d>c[0])CL[sid]=[d,m.k];else if(d===c[0]&&!c[1].includes(m.k))c[1]+=m.k}));
  const rec=[...new Map(acts.sort((a,b)=>a[0]<b[0]?1:-1).map(a=>[a[0]+a[1],a])).values()].slice(0,2).map(a=>[short(a[0]),a[1]]);
  const cn=P.map(p=>cnt[p.sid]||0),rr=P.map(p=>rk[p.sid]||0),mx=Math.max(...cn),favs=P.filter((p,i)=>cn[i]===mx).map(p=>p.n),crowns=P.filter((p,i)=>rr[i]===1).map(p=>p.n);
  const lb=crewLb(m.id),any=lb.w||lb.h||lb.c||{};
  CREW.push({k:m.k,c:m.c,n:nm(any)||m.k,cn,rk:rr,w:lb.w?[lb.w.score,R(lb.w),lb.w.athlete_rank]:null,h:lb.h?[lb.h.score,R(lb.h),lb.h.athlete_rank]:null,cb:lb.c?[lb.c.score,lb.c.athlete_rank]:null,
   hk:cn.reduce((s,x)=>s+x,0),recent:rec,fav:`${favs.slice(0,2).join(' and ')}, ${mx} times${favs.length>1?' each':''}.${crowns.length?` Holds the crown on ${crowns.join(' and ')}.`:''}`})});

 step('Reading the weather');
 const L=PM_CONFIG.areas;
 const q=`latitude=${L.map(l=>l[1]).join(',')}&longitude=${L.map(l=>l[2]).join(',')}&elevation=${L.map(l=>l[3]).join(',')}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max&hourly=temperature_2m,precipitation_probability&forecast_days=7&timezone=Asia%2FHong_Kong`;
 const HKO='https://data.weather.gov.hk/weatherAPI/opendata/weather.php?lang=en&dataType=';
 const [om,flw,fnd,warn]=await Promise.all([get('https://api.open-meteo.com/v1/forecast?'+q),get(HKO+'flw'),get(HKO+'fnd'),get(HKO+'warnsum')]);
 const OM=Array.isArray(om)?om:[om],r1=x=>Math.round(x*10)/10;
 const DAYS=OM[0].daily.time;
 const WD=OM.map(o=>o.daily.time.map((t,j)=>[o.daily.weather_code[j],r1(o.daily.temperature_2m_max[j]),r1(o.daily.temperature_2m_min[j]),r1(o.daily.precipitation_sum[j]),o.daily.precipitation_probability_max[j]??0,Math.round(o.daily.wind_speed_10m_max[j]),Math.round(o.daily.wind_gusts_10m_max[j]),r1(o.daily.uv_index_max[j])]));
 const WH=OM.map(o=>DAYS.map(d=>[8,11,14,17].map(h=>{const i=o.hourly.time.indexOf(`${d}T${String(h).padStart(2,'0')}:00`);return i<0?[0,0]:[Math.round(o.hourly.temperature_2m[i]),o.hourly.precipitation_probability[i]??0]})));
 const FND=arr(fnd&&fnd.weatherForecast).slice(0,9).map(f=>[`${String(f.week).slice(0,3)} ${+String(f.forecastDate).slice(6)}`,f.forecastWeather,f.forecastMaxtemp&&f.forecastMaxtemp.value,f.forecastMintemp&&f.forecastMintemp.value]);
 const wn=Object.values(warn||{}).map(w=>w&&w.name).filter(Boolean);
 const fire=flw&&flw.fireDangerWarning;
 return {v:1,fetched:new Date().toISOString(),P,A:L,DAYS,WD,WH,FND,
  flw:[flw&&flw.forecastDesc,flw&&flw.outlook].filter(Boolean).join(' '),outlook:(flw&&flw.outlook)||'',
  warn:(wn.length?`In force: ${wn.join(', ')}.`:'No weather warnings in force.')+(fire?` ${fire}.`:' No fire danger warning.'),
  wxTime:(flw&&flw.updateTime)||'',FEED,WEEK,LBH,HIST,LBS,WLB,MV,nbAthletes:(nba&&nba.nb_athletes)||lbs.W.length,CREW,CL};
}
