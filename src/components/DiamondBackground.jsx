import imgSrc from '../assets/image.png'

export default function DiamondBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div
        className="absolute -inset-2 bg-cover bg-center blur-[10px] brightness-[1.2] contrast-[.95] saturate-[.85] dark:brightness-[.9] dark:contrast-[1.1] dark:saturate-100"
        style={{ backgroundImage: `url("${imgSrc}")` }}
      />
      <div className="absolute inset-0 bg-[#F7F4F6]/35 dark:bg-[#00030E]/55" />
    </div>
  )
}
