import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva } from "class-variance-authority"
import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[14px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#235347] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#141415] hover:bg-[#27272a] dark:hover:bg-[#d4d4d8]",
        accent:
          "bg-[linear-gradient(135deg,#235347_0%,#163832_58%,#051F20_100%)] text-[#DAF1DE] border border-[#8EB69B]/20 hover:brightness-110 shadow-[0_6px_18px_-6px_rgba(35,83,71,0.5)]",
        destructive:
          "bg-[#dc2626] dark:bg-[#e5484d] text-white hover:bg-[#b91c1c]",
        outline:
          "border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#19191b] hover:bg-[#f4f4f5] dark:hover:bg-[#232325] text-[#171717] dark:text-[#ededed]",
        secondary:
          "bg-[#f4f4f5] dark:bg-[#232325] text-[#171717] dark:text-[#ededed] hover:bg-[#e4e4e7] dark:hover:bg-[#27272a]",
        ghost:
          "hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed]",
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
