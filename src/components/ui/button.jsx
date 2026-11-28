import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva } from "class-variance-authority"
import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[14px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D6A4F] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#1B4335] dark:bg-[#F1F5F2] text-[#F1F5F2] dark:text-[#102B24] hover:bg-[#2D6A4F] dark:hover:bg-[#d8e3dc]",
        accent:
          "bg-[#2D6A4F] text-[#F1F5F2] border border-[#95D5B2]/25 hover:bg-[#1B4335]",
        destructive:
          "bg-[#dc2626] dark:bg-[#e5484d] text-white hover:bg-[#b91c1c]",
        outline:
          "border border-[#1B4335]/15 dark:border-[#95D5B2]/15 bg-white dark:bg-[#171B19] hover:bg-[#F1F5F2] dark:hover:bg-[#1E2824] text-[#141917] dark:text-[#F1F5F2]",
        secondary:
          "bg-[#E7EDE9] dark:bg-[#1E2824] text-[#141917] dark:text-[#F1F5F2] hover:bg-[#d9e4dd] dark:hover:bg-[#26332E]",
        ghost:
          "hover:bg-[#1B4335]/[0.06] dark:hover:bg-[#95D5B2]/[0.08] text-[#3E4C46] dark:text-[#94A89E] hover:text-[#141917] dark:hover:text-[#F1F5F2]",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 px-3 text-[13px]",
        lg: "h-10 px-5",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button"
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      ref={ref}
      {...props}
    />
  )
})
Button.displayName = "Button"

export { Button }
