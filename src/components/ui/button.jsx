import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva } from "class-variance-authority"
import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[14px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B47A9A] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#2C1B2F] dark:bg-[#F3E9EC] text-[#F3E9EC] dark:text-[#00030E] hover:bg-[#5E3A5C] dark:hover:bg-[#e5d6dc]",
        accent:
          "bg-[#5E3A5C] text-[#F3E9EC] border border-[#B47A9A]/25 hover:bg-[#7A4D78]",
        destructive:
          "bg-[#9B3B4E]/10 text-[#8F2D42] border border-[#9B3B4E]/25 hover:bg-[#9B3B4E]/18 dark:bg-[#2C141E] dark:text-[#E5A4B3] dark:border-[#B47A9A]/28 dark:hover:bg-[#3D1B29] dark:hover:text-[#F3E9EC]",
        outline:
          "border border-[#2C1B2F]/15 dark:border-[#B47A9A]/18 bg-white dark:bg-[#0B0E1A] hover:bg-[#F7F4F6] dark:hover:bg-[#15192B] text-[#16131A] dark:text-[#F3E9EC]",
        secondary:
          "bg-[#EFEAEF] dark:bg-[#15192B] text-[#16131A] dark:text-[#F3E9EC] hover:bg-[#e3dbe3] dark:hover:bg-[#1E233A]",
        ghost:
          "hover:bg-[#2C1B2F]/[0.06] dark:hover:bg-[#B47A9A]/[0.08] text-[#4A4150] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC]",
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
