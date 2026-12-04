const buckets=new Map();
export function rateLimit(req,res,next){const key=req.ip||'unknown',now=Date.now(),windowMs=10*60*1000,max=5;const old=buckets.get(key);if(!old||now-old.start>windowMs){buckets.set(key,{start:now,count:1});return next();}if(old.count>=max)return res.status(429).json({error:'Too many messages. Please try again later.'});old.count++;next();}
