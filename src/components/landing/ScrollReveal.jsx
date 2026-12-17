import React, { useEffect, useRef, useState } from 'react';

const ScrollReveal = ({
    children,
    className = '',
    delay = 0,
    variant = 'up', // 'up' | 'scale' | 'left' | 'right'
    threshold = 0.12
}) => {
    const ref = useRef(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setVisible(true);
                    observer.unobserve(el);
                }
            },
            { threshold, rootMargin: '0px 0px -50px 0px' }
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [threshold]);

    return (
        <div
            ref={ref}
            className={`phn-sr phn-sr-${variant} ${visible ? 'visible' : ''} ${className}`}
            style={{ transitionDelay: `${delay}s` }}
        >
            {children}
        </div>
    );
};

export default ScrollReveal;
