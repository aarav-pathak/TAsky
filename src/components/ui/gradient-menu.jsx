import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Video, Users, Calendar, NotebookPen } from 'lucide-react';
import { cn } from "../../lib/utils";

const menuItems = [
  { title: 'Home', icon: <Home size={24} />, path: '/dashboard', gradientFrom: '#334155', gradientTo: '#94a3b8' },
  { title: 'Calendar', icon: <Calendar size={24} />, path: '/calendar', gradientFrom: '#56CCF2', gradientTo: '#2F80ED' },
  { title: 'Notes', icon: <NotebookPen size={24} />, path: '/notes', gradientFrom: '#FF9966', gradientTo: '#FF5E62' },
  { title: 'Team', icon: <Users size={24} />, path: '/team', gradientFrom: '#80FF72', gradientTo: '#7EE8FA' },
  { title: 'Meetings', icon: <Video size={24} />, path: '/meetings', gradientFrom: '#ffa9c6', gradientTo: '#f434e2' }
];

export default function GradientMenu() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <nav className="fixed bottom-6 md:bottom-10 left-1/2 -translate-x-1/2 z-50 w-[95%] max-w-fit">
      <ul className="flex gap-2 sm:gap-4 p-2 sm:p-4 bg-white/5 backdrop-blur-xl border border-white/10 rounded-full shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        {menuItems.map(({ title, icon, path, gradientFrom, gradientTo }, idx) => {
          const isActive = location.pathname.startsWith(path);
          
          return (
            <li
              key={idx}
              onClick={() => navigate(path)}
              style={{ 
                '--gradient-from': gradientFrom, 
                '--gradient-to': gradientTo 
              }}
              className={cn(
                "relative h-[50px] flex items-center justify-center transition-all duration-300 rounded-full group cursor-pointer overflow-hidden",
                isActive ? "w-[50px] sm:w-[130px] shadow-none" : "w-[50px] bg-white/10 sm:hover:w-[130px] hover:bg-white/90 hover:shadow-lg"
              )}
            >
              {/* Gradient background on hover/active */}
              <span className={cn(
                "absolute inset-0 rounded-full bg-[linear-gradient(45deg,var(--gradient-from),var(--gradient-to))] transition-all duration-300",
                isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              )}></span>

              {/* Blur glow */}
              <span className={cn(
                "absolute top-[5px] inset-x-0 h-full rounded-full bg-[linear-gradient(45deg,var(--gradient-from),var(--gradient-to))] blur-[12px] -z-10 transition-all duration-300",
                isActive ? "opacity-40" : "opacity-0 group-hover:opacity-40"
              )}></span>

              {/* Icon */}
              <span className={cn(
                "relative z-10 transition-all duration-300",
                isActive ? "sm:scale-0 sm:translate-x-[-20px]" : "sm:group-hover:scale-0 sm:group-hover:translate-x-[-20px] text-steel-400 dark:text-steel-300"
              )}>
                {icon}
              </span>

              {/* Title */}
              <span className={cn(
                "absolute text-white uppercase tracking-wider font-bold text-xs transition-all duration-300 hidden sm:block",
                isActive ? "scale-100 opacity-100" : "scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100 delay-75"
              )}>
                {title}
              </span>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
