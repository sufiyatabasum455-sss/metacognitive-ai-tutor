import * as Lucide from 'lucide-react'

/* Renders a lucide icon by name, with a safe fallback. */
export default function Icon({ name, size = 18, ...rest }) {
  const Cmp = Lucide[name] || Lucide.Circle
  return <Cmp size={size} strokeWidth={1.8} {...rest} />
}
