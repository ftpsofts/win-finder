import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from '../stores/useAppStore';

interface MotionModalProps {
  open: boolean;
  onClose?: () => void;
  ariaLabel: string;
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

export const MotionModal: React.FC<MotionModalProps> = ({
  open,
  onClose,
  ariaLabel,
  testId,
  className = 'wf-glass-panel w-full max-w-md p-5 flex flex-col gap-4',
  children,
}) => {
  const anim = useAppStore((s) => s.activeTheme.animations);
  const dur = anim.preset === 'none' ? 0 : Math.min(0.2, anim.durationFastMs / 1000);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: dur }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.32)' }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-label={ariaLabel}
            data-testid={testId}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{
              type: 'spring',
              stiffness: anim.springStiffness ?? 420,
              damping: anim.springDamping ?? 34,
              mass: anim.springMass ?? 0.9,
            }}
            onClick={(e) => e.stopPropagation()}
            className={className}
            style={{ boxShadow: 'var(--wf-shadow-modal)' }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
