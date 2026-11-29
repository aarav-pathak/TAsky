import { LoaderCircle } from 'lucide-react'
import { TaskFlowLogo } from '../design'

export default function PageLoader() {
  return (
    <div
      className="min-h-screen w-full bg-[#F7F7F4] dark:bg-[#151514] text-[#20201F] dark:text-[#F3F3EE] flex flex-col items-center justify-center gap-6"
      role="status"
      aria-label="Loading"
    >
      <TaskFlowLogo size={24} textClassName="text-[14px]" />
      <div className="flex items-center gap-2 text-[12px] text-[#737373] dark:text-[#85858b]">
        <LoaderCircle size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>Loading workspace</span>
      </div>
    </div>
  )
}
