import React from 'react';
import { motion } from 'framer-motion';

const MAC_SPRING = { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.85 };

/**
 * macOS-style sliding pill toggle switch driven strictly by `--wf-*` theme tokens.
 */
export const MacSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  testId?: string;
}> = ({ checked, onChange, label, disabled = false, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-testid={testId}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="wf-mac-switch wf-focusable"
    style={{
      background: checked ? 'var(--wf-accent)' : 'var(--wf-bg-active)',
      borderColor: checked ? 'transparent' : 'var(--wf-border-subtle)',
      opacity: disabled ? 0.5 : 1,
    }}
  >
    <motion.span
      layout
      transition={MAC_SPRING}
      className="wf-mac-switch-thumb"
      style={{
        marginLeft: checked ? 'auto' : 0,
      }}
    />
  </button>
);

/**
 * macOS-style frosted segmented control with sliding `layoutId` active pill.
 */
export function MacSegmentedControl<T extends string>({
  value,
  options,
  onChange,
  layoutId,
  fullWidth = false,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; testId?: string }>;
  onChange: (value: T) => void;
  layoutId: string;
  fullWidth?: boolean;
}) {
  return (
    <div
      className={`wf-mac-segmented ${fullWidth ? 'w-full' : ''}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={opt.testId}
            onClick={() => onChange(opt.value)}
            className={`wf-mac-segmented-btn wf-focusable ${fullWidth ? 'flex-1' : ''}`}
            style={{
              color: active ? 'var(--wf-text-primary)' : 'var(--wf-text-secondary)',
              fontWeight: active ? 600 : 500,
            }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={MAC_SPRING}
                className="wf-mac-segmented-thumb"
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * macOS-style capsule/rounded action button with specular top rim and spring tap.
 */
export const MacButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger';
  }
> = ({ variant = 'secondary', className = '', style, children, ...rest }) => {
  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          background: 'var(--wf-accent)',
          color: 'var(--wf-text-on-accent)',
          border: '1px solid transparent',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 1px 3px rgba(0,0,0,0.18)',
        }
      : variant === 'danger'
        ? {
            background: 'var(--wf-danger)',
            color: 'var(--wf-text-on-accent)',
            border: '1px solid transparent',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 1px 3px rgba(0,0,0,0.16)',
          }
        : {
            background: 'var(--wf-bg-hover)',
            color: 'var(--wf-text-primary)',
            border: '1px solid var(--wf-border-subtle)',
            boxShadow: 'inset 0 1px 0 var(--wf-border-specular)',
          };

  return (
    <motion.button
      type={rest.type ?? 'button'}
      whileTap={rest.disabled ? undefined : { scale: 0.96 }}
      whileHover={rest.disabled ? undefined : { scale: 1.015 }}
      transition={MAC_SPRING}
      className={`wf-mac-btn wf-focusable disabled:opacity-45 ${className}`}
      style={{ ...variantStyle, ...style }}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
};
