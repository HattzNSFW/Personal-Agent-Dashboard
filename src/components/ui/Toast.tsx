import { CheckCircle2 } from 'lucide-react'
import { useWorkspace } from '../../state/context'

export function Toast() {
  const { notice } = useWorkspace()
  if (!notice) return null
  return (
    <div className="toast" role="status">
      <CheckCircle2 size={17} />
      <span>{notice}</span>
    </div>
  )
}
