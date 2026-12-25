import { useNavigate } from 'react-router-dom'
import Icon from '../lib/Icon'
import { ProgressBar } from './UI'

export default function CourseCard({ course, showProgress = true }) {
  const navigate = useNavigate()
  return (
    <article
      className="course-card glass card-hover"
      style={{ '--accent': course.accent }}
      onClick={() => navigate(`/catalog/${course.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && navigate(`/catalog/${course.id}`)}
      aria-label={`Open course ${course.title}`}
    >
      <div className="course-art">
        <span className="glyph">
          <Icon name={course.icon} size={26} />
        </span>
        <span className="course-float tag" style={{ color: course.accent }}>{course.level.split(' → ')[0]}</span>
      </div>
      <div className="course-body">
        <div className="row-between" style={{ gap: 8 }}>
          <h3>{course.title}</h3>
          <span className="row tiny" style={{ gap: 3, color: 'var(--discovery)' }}>
            <Icon name="Star" size={12} /> {course.rating}
          </span>
        </div>
        <p className="small" style={{ color: 'var(--text-3)', lineHeight: 1.5 }}>{course.desc}</p>
        <div className="course-meta">
          <span className="row" style={{ gap: 4 }}><Icon name="Layers" size={12} /> {course.modules} modules</span>
          <span className="row" style={{ gap: 4 }}><Icon name="Users" size={12} /> {course.learners}</span>
        </div>
        {showProgress && (
          <div style={{ marginTop: 'auto', paddingTop: 6 }}>
            <div className="row-between tiny" style={{ marginBottom: 5 }}>
              <span className="dim">{course.progress > 0 ? 'In progress' : 'Not started'}</span>
              <span style={{ color: course.progress > 0 ? 'var(--text)' : 'var(--text-3)' }}>{course.progress}%</span>
            </div>
            <ProgressBar value={course.progress} className="thin" />
          </div>
        )}
      </div>
    </article>
  )
}
