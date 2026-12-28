interface SkeletonProps {
  className?: string
  width?: string | number
  height?: string | number
}

export function Skeleton({
  className,
  width = '100%',
  height = '1em',
}: SkeletonProps) {
  return (
    <div
      className={[
        'animate-pulse rounded-control bg-hisaab-paper',
        typeof width === 'string' ? `w-[${width}]` : `w-[${width}px]`,
        typeof height === 'string' ? `h-[${height}]` : `h-[${height}px]`,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  )
}
