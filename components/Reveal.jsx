'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Progressive reveal: content is fully visible without JavaScript; the entrance
 * animation only activates after hydration and is disabled for reduced motion.
 */
export default function Reveal({ children, delay = 0, as: Tag = 'div', className = '', style, ...rest }) {
  const ref = useRef(null);
  const [hidden, setHidden] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    setHidden(true);
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setVisible(true);
          setHidden(false);
          observer.disconnect();
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });
    observer.observe(node);
    // Elements already inside the first viewport should never wait for a scroll event.
    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      requestAnimationFrame(() => { setVisible(true); setHidden(false); });
    }
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      {...rest}
      className={`reveal ${hidden ? 'is-hidden' : ''} ${visible ? 'is-visible' : ''} ${className}`.trim()}
      style={delay || style ? { ...(style || {}), ...(delay ? { transitionDelay: `${delay}ms` } : {}) } : undefined}
    >
      {children}
    </Tag>
  );
}
