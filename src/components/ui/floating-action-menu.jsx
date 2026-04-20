import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "./button";
import { Plus } from "lucide-react";
import { cn } from "../../lib/utils";

const FloatingActionMenu = ({
  options,
  className,
  icon: Icon = Plus,
  direction = "up"
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  const toggleMenu = () => {
    setIsOpen(!isOpen);
  };

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={menuRef} className={cn("fixed bottom-8 right-8 z-50", className)}>
      <Button
        onClick={toggleMenu}
        className="w-10 h-10 rounded-full bg-steel-900 dark:bg-steel-100 hover:bg-steel-800 dark:hover:bg-steel-200 text-white dark:text-steel-900 shadow-[0_0_20px_rgba(0,0,0,0.2)] p-0 flex items-center justify-center transition-colors"
      >
        <motion.div
          animate={{ rotate: isOpen ? 45 : 0 }}
          transition={{
            duration: 0.3,
            ease: "easeInOut",
            type: "spring",
            stiffness: 300,
            damping: 20,
          }}
        >
          <Icon className="w-5 h-5" />
        </motion.div>
      </Button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, x: 10, y: direction === "up" ? 10 : -10, filter: "blur(10px)" }}
            animate={{ opacity: 1, x: 0, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: 10, y: direction === "up" ? 10 : -10, filter: "blur(10px)" }}
            transition={{
              duration: 0.4,
              type: "spring",
              stiffness: 300,
              damping: 25,
            }}
            className={cn(
              "absolute right-0 whitespace-nowrap",
              direction === "up" ? "bottom-12 mb-2" : "top-12 mt-2"
            )}
          >
            <div className={cn("flex flex-col items-end gap-2", direction === "down" && "flex-col")}>
              {options.map((option, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={{
                    duration: 0.2,
                    delay: index * 0.05,
                  }}
                >
                  <Button
                    onClick={() => {
                      option.onClick();
                      setIsOpen(false);
                    }}
                    size="sm"
                    className={cn(
                      "flex items-center gap-2 bg-white dark:bg-steel-800 text-steel-800 dark:text-steel-100 hover:bg-steel-50 dark:hover:bg-steel-700 shadow-md border border-steel-200 dark:border-steel-700 rounded-xl px-4 py-2 transition-colors",
                      option.className
                    )}
                  >
                    {option.Icon}
                    <span className="font-medium text-xs">{option.label}</span>
                  </Button>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default FloatingActionMenu;
