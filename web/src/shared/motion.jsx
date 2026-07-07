import { motion, useReducedMotion } from 'framer-motion'

// Shared motion vocabulary — every page imports from here instead of hand-rolling
// initial/animate/whileInView props, so motion stays visually consistent app-wide.

export const fadeInUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
}

export const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
}

// Mirrors the existing `.card:hover{transform:translateY(-2px)}` CSS convention already in
// styles.css — a continuation of that motion, not a new one.
export const hoverLiftProps = {
  whileHover: { y: -2 },
  whileTap: { scale: 0.98 },
  transition: { duration: 0.15, ease: 'easeOut' },
}

// Scroll-triggered fade/slide reveal wrapper. `once` defaults to true (reveal plays a single
// time per mount) since re-triggering on every scroll-past is distracting for a list-heavy app.
export function Reveal({ as = 'div', variants = fadeInUp, className, style, children, once = true, ...rest }) {
  const MotionTag = motion[as] || motion.div
  return (
    <MotionTag
      className={className}
      style={style}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, margin: '-80px' }}
      variants={variants}
      {...rest}
    >
      {children}
    </MotionTag>
  )
}

// Stagger-reveal wrapper for list/grid parents — children should use `variants={fadeInUp}`
// (or another child-variant) and no `initial`/`animate` of their own; the parent drives it.
export function StaggerGroup({ as = 'div', className, style, children, once = true, ...rest }) {
  const MotionTag = motion[as] || motion.div
  return (
    <MotionTag
      className={className}
      style={style}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, margin: '-80px' }}
      variants={staggerContainer}
      {...rest}
    >
      {children}
    </MotionTag>
  )
}

export { useReducedMotion }
