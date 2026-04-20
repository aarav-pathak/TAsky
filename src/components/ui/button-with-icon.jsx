import { Button } from "./button";
import { ArrowUpRight } from "lucide-react";
import { cn } from "../../lib/utils";

export const ButtonWithIcon = ({ 
  title = "Let's Collaborate", 
  icon: Icon = ArrowUpRight,
  className,
  onClick, 
  ...props 
}) => {
  return (
    <Button 
      onClick={onClick}
      {...props}
      className={cn(
        "relative text-sm font-medium rounded-full h-12 p-1 ps-6 pe-14 group transition-all duration-500 hover:ps-14 hover:pe-6 w-fit overflow-hidden cursor-pointer bg-steel-800 dark:bg-steel-200 text-white dark:text-steel-900 border border-steel-700 dark:border-steel-300 shadow-sm",
        className
      )}
    >
      <span className="relative z-10 transition-all duration-500">
        {title}
      </span>
      <div className="absolute right-1 w-10 h-10 bg-white dark:bg-steel-900 text-steel-900 dark:text-white rounded-full flex items-center justify-center transition-all duration-500 group-hover:right-[calc(100%-44px)] group-hover:rotate-45 shadow-sm">
        <Icon size={16} />
      </div>
    </Button>
  );
};

export default ButtonWithIcon;
