import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva } from "class-variance-authority"
import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[14px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A1A19A] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#30242F] dark:bg-[#F3F3EE] text-[#F3F3EE] dark:text-[#151514] hover:bg-[#5E3A5C] dark:hover:bg-[#e5d6dc]",
        accent:
          "bg-[#5E3A5C] text-[#F3F3EE] border border-[#A1A19A]/25 hover:bg-[#7A4D78]",
        destructive:
          "bg-[#9B3B4E]/10 text-[#8F2D42] border border-[#9B3B4E]/25 hover:bg-[#9B3B4E]/18 dark:bg-[#2C141E] dark:text-[#E5A4B3] dark:border-[#A1A19A]/28 dark:hover:bg-[#3D1B29] dark:hover:text-[#F3F3EE]",
        outline:
          "border border-[#30242F]/15 dark:border-[#A1A19A]/18 bg-white dark:bg-[#20201F] hover:bg-[#F7F7F4] dark:hover:bg-[#292926] text-[#20201F] dark:text-[#F3F3EE]",
        secondary:
          "bg-[#ECECE8] dark:bg-[#292926] text-[#20201F] dark:text-[#F3F3EE] hover:bg-[#e3dbe3] dark:hover:bg-[#1E233A]",
        ghost:
          "hover:bg-[#30242F]/[0.06] dark:hover:bg-[#A1A19A]/[0.08] text-[#585853] dark:text-[#9A9A93] hover:text-[#20201F] dark:hover:text-[#F3F3EE]",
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
