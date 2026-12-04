import { motion } from 'framer-motion';

export default function Loader({ onComplete }) {
  return <motion.div className="loader-screen" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .7 }} onAnimationComplete={() => {}}>
    <div className="loader-mark" aria-label="Loading portfolio">
      <motion.span className="loader-bracket left-bracket" initial={{ x: 0, opacity: 1 }} animate={{ x: '-23vw', opacity: 0 }} transition={{ delay: .75, duration: .85, ease: [0.76,0,0.24,1] }}>&lt;</motion.span>
      <motion.span className="loader-slash" initial={{ scale: 1, opacity: 1 }} animate={{ scale: 22, opacity: 0 }} transition={{ delay: 1.45, duration: 1.05, ease: [0.76,0,0.24,1] }}>/</motion.span>
      <motion.span className="loader-bracket right-bracket" initial={{ x: 0, opacity: 1 }} animate={{ x: '23vw', opacity: 0 }} transition={{ delay: .75, duration: .85, ease: [0.76,0,0.24,1] }}>&gt;</motion.span>
      <motion.span className="loader-code" animate={{ opacity: [1,.18,1,.18,1] }} transition={{ duration: .8, repeat: 1 }}>&lt;/&gt;</motion.span>
    </div>
    <motion.p className="loader-caption" initial={{ opacity: 0 }} animate={{ opacity: [0,1,.5,1] }} transition={{ delay: .35, duration: 1.3 }}>CRAFTING DIGITAL EXPERIENCES</motion.p>
    <motion.div className="loader-progress" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 2.15, ease: 'easeInOut' }} onAnimationComplete={onComplete} />
  </motion.div>;
}
