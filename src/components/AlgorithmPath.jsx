import { motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { SectionTitle } from './UI'

/* The study path of a course, ordered and scored by the algorithm of the learner's class. */
export default function AlgorithmPath({ plan, path = [], accent = 'var(--cyan)' }) {
  if (!plan) return null
  return (
    <div className="glass card">
      <SectionTitle
        title="Your study path"
        action={<span className="tag" style={{ color: accent }}>{plan.short}</span>}
        style={{ marginBottom: 12 }}
      />
      <div className="algo-head">
        <span className="mt-orb" style={{ width: 30, height: 30 }} />
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{plan.model}</div>
          <div className="tiny dim">Ported from {plan.repo} · {plan.questionLabel} questions</div>
        </div>
      </div>
      <p className="tiny dim" style={{ margin: '10px 0 14px', lineHeight: 1.5 }}>{plan.idea}</p>

      <div className="algo-path">
        {path.map((node, i) => (
          <motion.div
            key={node.id}
            className={`algo-node ${node.state}`}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.05, duration: 0.3 }}
          >
            <span className="algo-dot">
              <Icon name={node.done ? 'Check' : node.state === 'current' ? 'Play' : 'Circle'} size={10} />
            </span>
            <div className="algo-body">
              <div className="row-between" style={{ gap: 8 }}>
                <span className="algo-title">{node.title}</span>
                <span className="tiny" style={{ color: node.state === 'current' ? accent : 'var(--text-3)' }}>{node.mastery}%</span>
              </div>
              <div className="algo-bar">
                <i style={{ width: `${node.mastery}%`, background: node.done ? 'var(--mastery)' : node.state === 'current' ? accent : 'var(--surface-3)' }} />
              </div>
              <div className="tiny dim">
                {node.questions} questions · {node.minutes} min
                {node.state === 'current' ? ' · next' : node.weak ? ' · weak spot' : ''}
              </div>
            </div>
          </motion.div>
        ))}
      </div>
      <p className="tiny dim" style={{ marginTop: 10 }}>
        Order and estimates come from {plan.model} for the {plan.classKey} class.
      </p>
    </div>
  )
}
