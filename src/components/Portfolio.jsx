import { useEffect, useMemo, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { ArrowDown, ArrowUpRight, Github, Linkedin, Mail, Menu, X, Code2, Layers3, Sparkles } from 'lucide-react';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { db, firebaseReady } from '../lib/firebase';

const initialProfile = { name: 'Rajkumar', role: 'Frontend Developer', intro: 'I build thoughtful, interactive digital experiences with clean code and purposeful design.', about: 'I am a frontend developer who enjoys turning ideas into responsive, engaging and useful web experiences. I care about the details — from the first interaction to the final pixel.' };
const defaultTheme = { primary: '#0A0A0A', secondary: '#FFFFFF', accent: '#F3E9A8' };

function Portrait3D({ photo }) {
  const x = useMotionValue(0), y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 110, damping: 18 }), sy = useSpring(y, { stiffness: 110, damping: 18 });
  const rotateY = useTransform(sx, [-.5,.5], [-9,9]);
  const rotateX = useTransform(sy, [-.5,.5], [7,-7]);
  const onMove = e => { const r=e.currentTarget.getBoundingClientRect(); x.set((e.clientX-r.left)/r.width-.5); y.set((e.clientY-r.top)/r.height-.5); };
  const reset = () => { x.set(0); y.set(0); };
  return <motion.div className="portrait-stage" onMouseMove={onMove} onMouseLeave={reset} style={{ rotateX, rotateY }}>
    <div className="portrait-orbit orbit-one"/><div className="portrait-orbit orbit-two"/>
    <div className="portrait-glow"/>
    <div className="portrait-frame"><img src={photo || '/rajkumar-portrait.png'} alt="Rajkumar standing against a night city skyline" /></div>
    <div className="float-tag tag-top"><Code2 size={14}/> FRONTEND / CREATIVE</div>
    <div className="float-tag tag-bottom"><Sparkles size={14}/> BUILDING THE WEB</div>
  </motion.div>;
}

export default function Portfolio() {
  const [profile,setProfile]=useState(initialProfile), [theme,setTheme]=useState(defaultTheme), [projects,setProjects]=useState([]), [skills,setSkills]=useState(['React.js','JavaScript','Tailwind CSS','HTML & CSS','Responsive UI','Git & GitHub']);
  const [mobileOpen,setMobileOpen]=useState(false), [form,setForm]=useState({name:'',email:'',subject:'',message:''}), [status,setStatus]=useState('');
  useEffect(()=>{ if(!firebaseReady)return; (async()=>{ try { const [p,t,pr,s]=await Promise.all([getDocs(collection(db,'profile')),getDocs(collection(db,'siteSettings')),getDocs(query(collection(db,'projects'),orderBy('order','asc'))),getDocs(collection(db,'skills'))]); if(!p.empty)setProfile({...initialProfile,...p.docs[0].data()}); if(!t.empty)setTheme({...defaultTheme,...t.docs[0].data()}); setProjects(pr.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.visible!==false)); if(!s.empty)setSkills(s.docs.map(d=>d.data().name).filter(Boolean)); } catch(e){console.warn('Portfolio content could not be loaded:',e.message);} })(); },[]);
  useEffect(()=>{ document.documentElement.style.setProperty('--ink',theme.primary); document.documentElement.style.setProperty('--paper',theme.secondary); document.documentElement.style.setProperty('--accent',theme.accent); },[theme]);
  const nav=['About','Skills','Projects','Contact'];
  const sendMessage=async e=>{ e.preventDefault(); setStatus('Sending...'); try { const base=import.meta.env.VITE_API_URL || ''; const res=await fetch(`${base}/api/contact`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)}); if(!res.ok)throw new Error('Could not send message'); setStatus('Message sent — thank you!'); setForm({name:'',email:'',subject:'',message:''}); } catch { setStatus('Could not send right now. Please email me directly.'); } };
  return <main className="site-shell">
    <header className="site-header"><a className="wordmark" href="#home">R<span>.</span></a><nav className={mobileOpen?'nav-open':''}>{nav.map(n=><a key={n} href={`#${n.toLowerCase()}`} onClick={()=>setMobileOpen(false)}>{n}</a>)}<a className="nav-cta" href="#contact" onClick={()=>setMobileOpen(false)}>Let's talk <ArrowUpRight size={15}/></a></nav><button className="menu-toggle" onClick={()=>setMobileOpen(!mobileOpen)} aria-label="Toggle navigation">{mobileOpen?<X/>:<Menu/>}</button></header>
    <section className="hero" id="home"><div className="hero-grid"/><div className="hero-kicker"><span className="live-dot"/> AVAILABLE FOR CREATIVE COLLABORATIONS</div>
      <div className="hero-name-wrap"><motion.h1 initial={{opacity:0,y:40}} animate={{opacity:1,y:0}} transition={{duration:1,delay:.1}}>{profile.name.toUpperCase()}</motion.h1><span className="name-outline">DEVELOPER</span></div>
      <Portrait3D photo={profile.photoUrl}/>
      <motion.div className="hero-copy" initial={{opacity:0,y:25}} animate={{opacity:1,y:0}} transition={{delay:.45,duration:.8}}><p className="eyebrow">HELLO, I'M {profile.name.toUpperCase()}</p><h2>{profile.role}<span>.</span></h2><p>{profile.intro}</p><div className="hero-actions"><a className="button button-light" href="#projects">Explore my work <ArrowUpRight size={17}/></a><a className="text-link" href="#contact">Get in touch <ArrowUpRight size={15}/></a></div></motion.div>
      <a className="scroll-cue" href="#about"><span>SCROLL TO EXPLORE</span><ArrowDown size={15}/></a><div className="hero-index">01 / 04</div>
    </section>
    <section className="section about-section" id="about"><div className="section-label">01 — A LITTLE ABOUT ME</div><div className="about-layout"><h2>Curiosity turns<br/>ideas into <em>impact.</em></h2><div className="about-copy"><p>{profile.about}</p><p className="muted">Focused on building accessible, responsive and memorable interfaces.</p><a className="under-link" href="#contact">Let's create something <ArrowUpRight size={16}/></a></div></div></section>
    <section className="section skills-section" id="skills"><div className="section-label">02 — MY TOOLKIT</div><div className="section-heading"><h2>Tools of<br/><em>the trade.</em></h2><p>The technologies I use to bring ideas to life.</p></div><div className="skills-grid">{skills.map((s,i)=><motion.div className="skill-card" key={s} initial={{opacity:0,y:20}} whileInView={{opacity:1,y:0}} viewport={{once:true}} transition={{delay:i*.06}}><span>0{i+1}</span><strong>{s}</strong><ArrowUpRight size={16}/></motion.div>)}</div></section>
    <section className="section projects-section" id="projects"><div className="section-label">03 — SELECTED WORK</div><div className="section-heading"><h2>Things I've<br/><em>put out there.</em></h2><p>A selection of projects and experiments.</p></div>{projects.length?<div className="projects-grid">{projects.map((p,i)=><a className="project-card" key={p.id} href={p.liveUrl||'#'} target={p.liveUrl?'_blank':undefined} rel="noreferrer"><div className="project-image">{p.imageUrl?<img src={p.imageUrl} alt={p.title}/>:<div className="project-placeholder"><Layers3 size={38}/><span>PROJECT {String(i+1).padStart(2,'0')}</span></div>}<span className="project-arrow"><ArrowUpRight/></span></div><div className="project-meta"><div><h3>{p.title}</h3><p>{p.description}</p></div><span>{(p.technologies||[]).slice(0,2).join(' · ')}</span></div></a>)}</div>:<div className="empty-projects"><span>WORK IN PROGRESS</span><p>New projects are on the way. Check back soon.</p></div>}</section>
    <section className="contact-section" id="contact"><div className="section-label">04 — HAVE A PROJECT IN MIND?</div><div className="contact-layout"><div><h2>Let's make<br/>something <em>great.</em></h2><p>Have an idea, an opportunity, or just want to say hello? My inbox is open.</p><a className="email-link" href="mailto:hello@rajkumar.dev"><Mail size={17}/> hello@rajkumar.dev <ArrowUpRight size={16}/></a><div className="socials"><a href="https://github.com/" target="_blank" rel="noreferrer"><Github/> GitHub</a><a href="https://linkedin.com/" target="_blank" rel="noreferrer"><Linkedin/> LinkedIn</a></div></div><form className="contact-form" onSubmit={sendMessage}><label>Your name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Name"/></label><label>Email address<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="you@example.com"/></label><label>Subject<input value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})} placeholder="What's this about?"/></label><label>Message<textarea required rows="4" value={form.message} onChange={e=>setForm({...form,message:e.target.value})} placeholder="Tell me about your idea..."/></label><button className="button button-light" type="submit">Send message <ArrowUpRight size={16}/></button>{status&&<p className="form-status">{status}</p>}</form></div></section>
    <footer className="site-footer"><a className="wordmark" href="#home">R<span>.</span></a><span>DESIGNED & BUILT BY RAJKUMAR</span><a href="#home">BACK TO TOP ↑</a><span>© {new Date().getFullYear()}</span></footer>
  </main>;
}
