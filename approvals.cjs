'use strict';
const {DatabaseSync}=require('node:sqlite');
const {isAbsolute}=require('node:path');

function approvals(file){
  if(!file || !isAbsolute(file)) throw Error('Set AI_DB to an absolute path in a private directory.');
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS approvals(
      email TEXT PRIMARY KEY,
      status TEXT NOT NULL CHECK(status IN ('pending','approved','denied')),
      changed TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
  const find=db.prepare('SELECT status FROM approvals WHERE email=?');
  const submit=db.prepare("INSERT INTO approvals(email,status) VALUES(?, 'pending') ON CONFLICT(email) DO NOTHING");
  const decide=db.prepare('UPDATE approvals SET status=?,changed=CURRENT_TIMESTAMP WHERE email=?');
  const status=email=>find.get(email)?.status||'available';
  return {
    status,
    request(email){submit.run(email);return status(email)},
    list:()=>db.prepare('SELECT * FROM approvals ORDER BY changed DESC').all(),
    decide(email,approved){
      if(!decide.run(approved?'approved':'denied',email).changes) throw Error('No request for this email');
    },
    close:()=>db.close()
  };
}

if(require.main===module){
  const [action,email]=process.argv.slice(2);
  const store=approvals(process.env.AI_DB);
  try{
    if(action==='list') console.table(store.list());
    else if(['approve','deny','revoke'].includes(action)&&email){
      const address=email.trim().toLowerCase();
      store.decide(address,action==='approve');
      console.log(address,store.status(address));
    }else throw Error('Use list, approve EMAIL, deny EMAIL or revoke EMAIL');
  }finally{store.close();}
}
module.exports=approvals;
