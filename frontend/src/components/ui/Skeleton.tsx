interface SkeletonProps {
  className?: string
}

export function Skeleton({ className }: SkeletonProps) {
  return <div className={['animate-pulse rounded-control bg-line/50', className].filter(Boolean).join(' ')} />
}
