import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'

const buttonVariants = cva(
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-emerald-900 text-white hover:bg-emerald-800',
        outline: 'border border-stone-300 bg-white hover:bg-stone-100',
        ghost: 'hover:bg-stone-100',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export function Button({
  asChild,
  variant,
  className,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button'
  return (
    <Component
      className={twMerge(buttonVariants({ variant }), className)}
      {...props}
    />
  )
}
