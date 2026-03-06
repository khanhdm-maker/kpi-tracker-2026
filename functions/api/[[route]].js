// functions/api/[[route]].js
// Cloudflare Pages Functions - handles ALL /api/* routes
// Requires D1 binding named "DB"

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
};

const ok  = (d,s=200) => new Response(JSON.stringify(d),{status:s,headers:{'Content-Type':'application/json',...CORS}});
const err = (m,s=400) => new Response(JSON.stringify({error:m}),{status:s,headers:{'Content-Type':'application/json',...CORS}});

async function sha(pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pw+'kpi2026'));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
const uid = p => `${p}_${crypto.randomUUID().replace(/-/g,'').slice(0,16)}`;

async function auth(req, db) {
  const tok = req.headers.get('Authorization')?.replace('Bearer ','');
  if(!tok) return null;
  const now = Math.floor(Date.now()/1000);
  return await db.prepare(
    `SELECT u.id,u.email,u.name,u.role FROM sessions s
     JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?`
  ).bind(tok,now).first() || null;
}

async function canAccess(me, targetId, db) {
  if(me.id===targetId||me.role==='admin') return true;
  if(me.role==='manager') {
    const r = await db.prepare(
      `SELECT 1 FROM team_members tm JOIN teams t ON t.id=tm.team_id
       WHERE t.manager_id=? AND tm.user_id=?`
    ).bind(me.id,targetId).first();
    return !!r;
  }
  return false;
}

const KPI = [
  {month:1,revenue:2000000,profit:181818},{month:2,revenue:2060000,profit:187273},
  {month:3,revenue:2121800,profit:192891},{month:4,revenue:2227890,profit:202535},
  {month:5,revenue:2339285,profit:212662},{month:6,revenue:2456249,profit:223295},
  {month:7,revenue:2652749,profit:241159},{month:8,revenue:2864969,profit:260452},
  {month:9,revenue:3094166,profit:281288},{month:10,revenue:3403583,profit:309417},
  {month:11,revenue:3743941,profit:340358},{month:12,revenue:4118335,profit:374394},
];

export async function onRequest({request, env}) {
  const db = env.DB;
  if(!db) return err('D1 database not bound. Add binding DB in Cloudflare Pages settings.',500);
  if(request.method==='OPTIONS') return new Response(null,{status:204,headers:CORS});

  const url  = new URL(request.url);
  const path = url.pathname.replace(/^\/api/,'');
  const meth = request.method;
  let body   = {};
  if(['POST','PUT','PATCH'].includes(meth)) body = await request.json().catch(()=>({}));

  // ── AUTH ──────────────────────────────────────────────────────────────────

  if(path==='/auth/login' && meth==='POST') {
    const {email,password}=body;
    if(!email||!password) return err('Email và mật khẩu bắt buộc');
    const u = await db.prepare('SELECT * FROM users WHERE email=?').bind(email.toLowerCase()).first();
    if(!u) return err('Sai thông tin đăng nhập',401);
    const h = await sha(password);
    const valid = u.password_hash===h || (u.password_hash==='SEED' && password==='Admin@2026');
    if(!valid) return err('Sai thông tin đăng nhập',401);
    if(u.password_hash==='SEED') await db.prepare('UPDATE users SET password_hash=? WHERE id=?').bind(h,u.id).run();
    const tok = crypto.randomUUID()+'-'+crypto.randomUUID();
    await db.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)').bind(tok,u.id,Math.floor(Date.now()/1000)+604800).run();
    return ok({token:tok, user:{id:u.id,email:u.email,name:u.name,role:u.role}});
  }

  if(path==='/auth/register' && meth==='POST') {
    const {email,password,name}=body;
    if(!email||!password||!name) return err('Điền đầy đủ thông tin');
    if(password.length<6) return err('Mật khẩu tối thiểu 6 ký tự');
    const ex = await db.prepare('SELECT id FROM users WHERE email=?').bind(email.toLowerCase()).first();
    if(ex) return err('Email đã được đăng ký',409);
    const id2 = uid('usr');
    await db.prepare('INSERT INTO users(id,email,name,password_hash,role) VALUES(?,?,?,?,?)').bind(id2,email.toLowerCase(),name,await sha(password),'member').run();
    const tok = crypto.randomUUID()+'-'+crypto.randomUUID();
    await db.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)').bind(tok,id2,Math.floor(Date.now()/1000)+604800).run();
    return ok({token:tok, user:{id:id2,email:email.toLowerCase(),name,role:'member'}},201);
  }

  if(path==='/auth/logout' && meth==='POST') {
    const tok = request.headers.get('Authorization')?.replace('Bearer ','');
    if(tok) await db.prepare('DELETE FROM sessions WHERE token=?').bind(tok).run();
    return ok({ok:true});
  }

  // All below require auth
  const me = await auth(request, db);

  if(path==='/auth/me' && meth==='GET') {
    if(!me) return err('Unauthorized',401);
    return ok({user:me});
  }

  if(!me) return err('Unauthorized',401);

  // ── USERS ─────────────────────────────────────────────────────────────────

  if(path==='/users' && meth==='GET') {
    if(!['admin','manager'].includes(me.role)) return err('Forbidden',403);
    let rows;
    if(me.role==='admin') {
      rows = await db.prepare('SELECT id,email,name,role,created_at FROM users ORDER BY created_at DESC').all();
    } else {
      rows = await db.prepare(
        `SELECT DISTINCT u.id,u.email,u.name,u.role,u.created_at FROM users u
         JOIN team_members tm ON tm.user_id=u.id JOIN teams t ON t.id=tm.team_id
         WHERE t.manager_id=? ORDER BY u.created_at DESC`
      ).bind(me.id).all();
    }
    return ok({users:rows.results});
  }

  const roleM = path.match(/^\/users\/([^/]+)\/role$/);
  if(roleM && meth==='PUT') {
    if(me.role!=='admin') return err('Forbidden',403);
    const tid=roleM[1];
    if(tid===me.id) return err('Không thể tự đổi role');
    const {role}=body;
    if(!['admin','manager','member'].includes(role)) return err('Role không hợp lệ');
    await db.prepare('UPDATE users SET role=? WHERE id=?').bind(role,tid).run();
    return ok({ok:true,role});
  }

  const delM = path.match(/^\/users\/([^/]+)$/);
  if(delM && meth==='DELETE') {
    if(me.role!=='admin') return err('Forbidden',403);
    const tid=delM[1];
    if(tid===me.id) return err('Không thể tự xóa');
    await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(tid).run();
    await db.prepare('DELETE FROM team_members WHERE user_id=?').bind(tid).run();
    await db.prepare('DELETE FROM kpi_daily WHERE user_id=?').bind(tid).run();
    await db.prepare('DELETE FROM kpi_monthly WHERE user_id=?').bind(tid).run();
    await db.prepare('DELETE FROM users WHERE id=?').bind(tid).run();
    return ok({ok:true});
  }

  // ── KPI MONTHLY ───────────────────────────────────────────────────────────

  const moG = path.match(/^\/kpi\/([^/]+)\/monthly$/);
  if(moG && meth==='GET') {
    const uid2=moG[1];
    if(!await canAccess(me,uid2,db)) return err('Forbidden',403);
    const year=url.searchParams.get('year')||new Date().getFullYear();
    const rows=await db.prepare('SELECT month,revenue,cost,profit FROM kpi_monthly WHERE user_id=? AND year=?').bind(uid2,+year).all();
    return ok({monthly:rows.results,year:+year});
  }

  const moS = path.match(/^\/kpi\/([^/]+)\/monthly\/(\d+)\/(\d+)$/);
  if(moS && meth==='PUT') {
    const [,uid2,year,month]=moS;
    if(!await canAccess(me,uid2,db)) return err('Forbidden',403);
    const {revenue,cost,profit}=body;
    await db.prepare(
      `INSERT INTO kpi_monthly(id,user_id,year,month,revenue,cost,profit)
       VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(user_id,year,month) DO UPDATE SET
         revenue=excluded.revenue,cost=excluded.cost,profit=excluded.profit,
         updated_at=unixepoch()`
    ).bind(uid('km'),uid2,+year,+month,revenue??null,cost??null,profit??null).run();
    return ok({ok:true});
  }

  // ── KPI DAILY ─────────────────────────────────────────────────────────────

  const daG = path.match(/^\/kpi\/([^/]+)\/daily\/(\d+)\/(\d+)$/);
  if(daG && meth==='GET') {
    const [,uid2,year,month]=daG;
    if(!await canAccess(me,uid2,db)) return err('Forbidden',403);
    const rows=await db.prepare('SELECT day,revenue,cost FROM kpi_daily WHERE user_id=? AND year=? AND month=?').bind(uid2,+year,+month).all();
    return ok({daily:rows.results});
  }

  const daS = path.match(/^\/kpi\/([^/]+)\/daily\/(\d+)\/(\d+)\/(\d+)$/);
  if(daS && meth==='PUT') {
    const [,uid2,year,month,day]=daS;
    if(!await canAccess(me,uid2,db)) return err('Forbidden',403);
    const {revenue,cost}=body;
    await db.prepare(
      `INSERT INTO kpi_daily(id,user_id,year,month,day,revenue,cost)
       VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(user_id,year,month,day) DO UPDATE SET
         revenue=excluded.revenue,cost=excluded.cost,updated_at=unixepoch()`
    ).bind(uid('kd'),uid2,+year,+month,+day,revenue??null,cost??null).run();
    return ok({ok:true});
  }

  // ── KPI SUMMARY ───────────────────────────────────────────────────────────

  const suM = path.match(/^\/kpi\/([^/]+)\/summary\/(\d+)$/);
  if(suM && meth==='GET') {
    const [,uid2,year]=suM;
    if(!await canAccess(me,uid2,db)) return err('Forbidden',403);

    const tm2 = await db.prepare(
      `SELECT tm.kpi_revenue_override,tm.kpi_profit_override FROM team_members tm
       JOIN teams t ON t.id=tm.team_id WHERE tm.user_id=? LIMIT 1`
    ).bind(uid2).first();

    let kpiT = KPI;
    if(tm2?.kpi_revenue_override) {
      try {
        const rO=JSON.parse(tm2.kpi_revenue_override), pO=JSON.parse(tm2.kpi_profit_override||'[]');
        kpiT=KPI.map((k,i)=>({...k,revenue:rO[i]||k.revenue,profit:pO[i]||k.profit}));
      } catch {}
    }

    const mo=await db.prepare('SELECT month,revenue,cost,profit FROM kpi_monthly WHERE user_id=? AND year=?').bind(uid2,+year).all();
    const da=await db.prepare('SELECT month,SUM(revenue) r,SUM(cost) c FROM kpi_daily WHERE user_id=? AND year=? GROUP BY month').bind(uid2,+year).all();
    const dm={}; da.results.forEach(d=>{dm[d.month]=d;});

    const summary=kpiT.map(k=>{
      const m=mo.results.find(r=>r.month===k.month), d=dm[k.month];
      const rev=d?.r??m?.revenue??null, cost=d?.c??m?.cost??null;
      const profit=m?.profit??(rev!=null&&cost!=null?rev-cost:null);
      return {month:k.month,kpi_revenue:k.revenue,kpi_profit:k.profit,revenue:rev,cost,profit,roi:rev&&profit!=null?+(profit/rev*100).toFixed(2):null};
    });
    return ok({summary,year:+year,kpi_targets:summary.map(s=>({month:s.month,kpi_revenue:s.kpi_revenue,kpi_profit:s.kpi_profit}))});
  }

  // ── TEAMS ─────────────────────────────────────────────────────────────────

  if(path==='/teams' && meth==='GET') {
    if(!['admin','manager'].includes(me.role)) return err('Forbidden',403);
    let teams;
    if(me.role==='admin') {
      teams=await db.prepare(`SELECT t.*,u.name manager_name,(SELECT COUNT(*) FROM team_members WHERE team_id=t.id) member_count FROM teams t JOIN users u ON u.id=t.manager_id ORDER BY t.created_at DESC`).all();
    } else {
      teams=await db.prepare(`SELECT t.*,u.name manager_name,(SELECT COUNT(*) FROM team_members WHERE team_id=t.id) member_count FROM teams t JOIN users u ON u.id=t.manager_id WHERE t.manager_id=? ORDER BY t.created_at DESC`).bind(me.id).all();
    }
    return ok({teams:teams.results});
  }

  if(path==='/teams' && meth==='POST') {
    if(!['admin','manager'].includes(me.role)) return err('Forbidden',403);
    const {name}=body;
    if(!name) return err('Tên team bắt buộc');
    const id2=uid('team');
    await db.prepare('INSERT INTO teams(id,name,manager_id) VALUES(?,?,?)').bind(id2,name,me.id).run();
    return ok({ok:true,id:id2});
  }

  const teamM = path.match(/^\/teams\/([^/]+)$/);
  if(teamM) {
    const tid=teamM[1];
    const team=await db.prepare('SELECT * FROM teams WHERE id=?').bind(tid).first();
    if(!team) return err('Team không tồn tại',404);
    const canMgr=me.role==='admin'||team.manager_id===me.id;

    if(meth==='GET') {
      if(!canMgr) return err('Forbidden',403);
      const mems=await db.prepare(
        `SELECT u.id,u.email,u.name,u.role,tm.kpi_revenue_override,tm.kpi_profit_override,tm.added_at
         FROM team_members tm JOIN users u ON u.id=tm.user_id WHERE tm.team_id=?`
      ).bind(tid).all();
      return ok({team,members:mems.results});
    }
    if(meth==='PUT') {
      if(!canMgr) return err('Forbidden',403);
      if(body.name) await db.prepare('UPDATE teams SET name=? WHERE id=?').bind(body.name,tid).run();
      return ok({ok:true});
    }
    if(meth==='DELETE') {
      if(!canMgr) return err('Forbidden',403);
      await db.prepare('DELETE FROM team_members WHERE team_id=?').bind(tid).run();
      await db.prepare('DELETE FROM teams WHERE id=?').bind(tid).run();
      return ok({ok:true});
    }
  }

  const memM = path.match(/^\/teams\/([^/]+)\/members$/);
  if(memM && meth==='POST') {
    const tid=memM[1];
    const team=await db.prepare('SELECT * FROM teams WHERE id=?').bind(tid).first();
    if(!team) return err('Team không tồn tại',404);
    if(me.role!=='admin'&&team.manager_id!==me.id) return err('Forbidden',403);
    const {userId}=body;
    if(!await db.prepare('SELECT id FROM users WHERE id=?').bind(userId).first()) return err('User không tồn tại',404);
    await db.prepare('INSERT OR IGNORE INTO team_members(team_id,user_id) VALUES(?,?)').bind(tid,userId).run();
    return ok({ok:true});
  }

  const memDM = path.match(/^\/teams\/([^/]+)\/members\/([^/]+)$/);
  if(memDM) {
    const [,tid,userId]=memDM;
    const team=await db.prepare('SELECT * FROM teams WHERE id=?').bind(tid).first();
    if(!team) return err('Team không tồn tại',404);
    if(me.role!=='admin'&&team.manager_id!==me.id) return err('Forbidden',403);

    if(meth==='DELETE') {
      await db.prepare('DELETE FROM team_members WHERE team_id=? AND user_id=?').bind(tid,userId).run();
      return ok({ok:true});
    }
    if(meth==='PUT') {
      const {kpi_revenue_override,kpi_profit_override}=body;
      await db.prepare(
        `UPDATE team_members SET kpi_revenue_override=?,kpi_profit_override=? WHERE team_id=? AND user_id=?`
      ).bind(
        kpi_revenue_override?JSON.stringify(kpi_revenue_override):null,
        kpi_profit_override?JSON.stringify(kpi_profit_override):null,
        tid,userId
      ).run();
      return ok({ok:true});
    }
  }

  const repM = path.match(/^\/teams\/([^/]+)\/report$/);
  if(repM && meth==='GET') {
    const tid=repM[1];
    const team=await db.prepare('SELECT * FROM teams WHERE id=?').bind(tid).first();
    if(!team) return err('Team không tồn tại',404);
    if(me.role!=='admin'&&team.manager_id!==me.id) return err('Forbidden',403);

    const year=+(url.searchParams.get('year')||new Date().getFullYear());
    const mems=await db.prepare(
      `SELECT u.id,u.name,u.email,u.role,tm.kpi_revenue_override,tm.kpi_profit_override
       FROM team_members tm JOIN users u ON u.id=tm.user_id WHERE tm.team_id=?`
    ).bind(tid).all();

    const memberReports=await Promise.all(mems.results.map(async mb=>{
      const mo=await db.prepare('SELECT month,revenue,cost,profit FROM kpi_monthly WHERE user_id=? AND year=?').bind(mb.id,year).all();
      let kpiT=KPI;
      if(mb.kpi_revenue_override){
        try{const r=JSON.parse(mb.kpi_revenue_override),p=JSON.parse(mb.kpi_profit_override||'[]');kpiT=KPI.map((k,i)=>({...k,revenue:r[i]||k.revenue,profit:p[i]||k.profit}));}catch{}
      }
      const tR=mo.results.reduce((s,r)=>s+(r.revenue||0),0);
      const tC=mo.results.reduce((s,r)=>s+(r.cost||0),0);
      const tP=mo.results.reduce((s,r)=>s+(r.profit||(r.revenue-r.cost)||0),0);
      const kR=kpiT.reduce((s,k)=>s+k.revenue,0);
      const kP=kpiT.reduce((s,k)=>s+k.profit,0);
      return {...mb,kpi_revenue_override:undefined,kpi_profit_override:undefined,monthly:mo.results,totals:{revenue:tR,cost:tC,profit:tP,kpi_revenue:kR,kpi_profit:kP}};
    }));

    return ok({team,members:memberReports,year});
  }

  return err('Not found',404);
}
