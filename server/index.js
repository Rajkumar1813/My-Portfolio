import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { rateLimit } from './rate-limit.js';

const app=express();
app.use(cors({origin:true}));
app.use(express.json({limit:'20kb'}));
let firestore=null;
try{if(process.env.FIREBASE_SERVICE_ACCOUNT_JSON){const credentials=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);initializeApp({credential:cert(credentials)});firestore=getFirestore();}else console.warn('FIREBASE_SERVICE_ACCOUNT_JSON is not set; contact API will return setup error.');}catch(e){console.error('Firebase Admin initialization failed:',e.message);}
app.get('/api/health',(_req,res)=>res.json({ok:true,service:'rajkumar-portfolio-api'}));
app.post('/api/contact',rateLimit,async(req,res)=>{try{const {name,email,subject='',message}=req.body||{};if(!name||!email||!message||String(name).length>100||String(email).length>200||String(message).length>5000)return res.status(400).json({error:'Please provide valid name, email and message.'});if(!firestore)return res.status(503).json({error:'Contact service is not configured yet.'});await firestore.collection('contactSubmissions').add({name:String(name).trim(),email:String(email).trim(),subject:String(subject).trim().slice(0,200),message:String(message).trim(),createdAt:FieldValue.serverTimestamp(),status:'new'});return res.status(201).json({ok:true});}catch(e){console.error(e);return res.status(500).json({error:'Could not save message.'});}});
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Something went wrong.'});});
const port=process.env.PORT||5050;app.listen(port,()=>console.log(`Portfolio API listening on ${port}`));
