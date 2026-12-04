import { useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Routes, Route } from 'react-router-dom';
import Loader from './components/Loader';
import Portfolio from './components/Portfolio';
import Admin from './pages/Admin';
function Home(){const [loading,setLoading]=useState(!sessionStorage.getItem('portfolio-intro-seen'));useEffect(()=>{if(!loading)return;const t=setTimeout(()=>{setLoading(false);sessionStorage.setItem('portfolio-intro-seen','1');},2550);return()=>clearTimeout(t);},[loading]);return <><Portfolio/><AnimatePresence>{loading&&<Loader onComplete={()=>{setLoading(false);sessionStorage.setItem('portfolio-intro-seen','1');}}/>}</AnimatePresence></>}
export default function App(){return <Routes><Route path="/admin" element={<Admin/>}/><Route path="*" element={<Home/>}/></Routes>}
