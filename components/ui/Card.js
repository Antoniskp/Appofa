'use client';

import { useState, forwardRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';

/**
 * Reusable card component for consistent layouts
 * 
 * @param {React.ReactNode} children - Card content
 * @param {React.ReactNode} header - Optional header section
 * @param {React.ReactNode} footer - Optional footer section
 * @param {string} variant - Card style variant
 *   - 'default': White background with shadow (default)
 *   - 'outlined': White background with border, no shadow
 *   - 'elevated': Larger shadow for emphasis
 * @param {boolean} hoverable - Enable hover effect (lift + shadow increase)
 * @param {boolean} clickable - Make entire card clickable (cursor pointer)
 * @param {string} href - If provided, card becomes a link
 * @param {function} onClick - Click handler for card
 * @param {string} padding - Padding size (none, sm, md, lg)
 * @param {string} className - Additional CSS classes
 */
const Card = forwardRef(function Card({ 
  children,
  header,
  footer,
  variant = 'default',
  hoverable = false,
  clickable = false,
  href,
  onClick,
  padding = 'md',
  className = ''
}, ref) {
  const variants = {
    default: 'bg-white rounded-2xl shadow-sm border border-brand-border',
    outlined: 'bg-white rounded-2xl border border-brand-border',
    elevated: 'bg-white rounded-2xl shadow-md border border-brand-border'
  };
  
  const paddings = {
    none: '',
    sm: 'p-4',
    md: 'p-6',
    lg: 'p-8'
  };
  
  const hoverClasses = hoverable || clickable || href || onClick
    ? variant === 'elevated' ? 'hover:shadow-lg hover:-translate-y-0.5 hover:border-copper/40 transition-all duration-200 cursor-pointer' : 'hover:shadow-md hover:-translate-y-0.5 hover:border-copper/40 transition-all duration-200 cursor-pointer'
    : '';
  
  const baseClasses = `${variants[variant]} ${hoverClasses} ${className}`;
  
  const cardContent = padding === 'none' ? (
    <>
      {header && (
        <div className="border-b border-gray-200">
          {header}
        </div>
      )}
      {children}
      {footer && (
        <div className="border-t border-gray-200 bg-gray-50">
          {footer}
        </div>
      )}
    </>
  ) : (
    <>
      {header && (
        <div className={`border-b border-gray-200 ${paddings[padding]}`}>
          {header}
        </div>
      )}
      
      <div className={paddings[padding]}>
        {children}
      </div>
      
      {footer && (
        <div className={`border-t border-gray-200 bg-gray-50 ${paddings[padding]}`}>
          {footer}
        </div>
      )}
    </>
  );
  
  // Card as link
  if (href) {
    return (
      <Link href={href} className={`block ${baseClasses}`}>
        {cardContent}
      </Link>
    );
  }
  
  // Clickable card
  if (onClick) {
    return (
      <div 
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick(e);
          }
        }}
        role="button"
        tabIndex={0}
        className={baseClasses}
      >
        {cardContent}
      </div>
    );
  }
  
  // Regular card
  return (
    <div ref={ref} className={baseClasses}>
      {cardContent}
    </div>
  );
});

export default Card;

/**
 * Card with image on the left (for article lists, etc.)
 */
export function ImageCard({
  image,
  imageAlt,
  imageFallback,
  imageClassName = 'w-32 h-24',
  imageSizes = '128px',
  children,
  href,
  onClick,
  hoverable = true,
  className = ''
}) {
  const [imageError, setImageError] = useState(false);
  const imageSrc = imageError && imageFallback ? imageFallback : image;
  
  const content = (
    <div className="flex">
      <div className={`relative flex-shrink-0 overflow-hidden ${imageClassName}`}>
        <Image
          src={imageSrc} 
          alt={imageAlt} 
          width={1280}
          height={720}
          sizes={imageSizes}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={(_e) => {
            if (!imageError && imageFallback) {
              setImageError(true);
            }
          }}
        />
      </div>
      <div className="p-6 flex-1 min-w-0 flex flex-col">
        {children}
      </div>
    </div>
  );
  
  return (
    <Card 
      hoverable={hoverable} 
      onClick={onClick}
      href={href}
      padding="none" 
      className={className}
    >
      {content}
    </Card>
  );
}

/**
 * Card with image on top (for grid layouts)
 */
export function ImageTopCard({
  image,
  imageAlt,
  imageFallback,
  imageClassName = 'h-48',
  imageSizes = '(max-width: 767px) 100vw, (max-width: 1279px) 50vw, 33vw',
  imageOverlay,
  children,
  footer,
  href,
  hoverable = true,
  className = ''
}) {
  const [imageError, setImageError] = useState(false);
  const imageSrc = imageError && imageFallback ? imageFallback : image;
  
  const content = (
    <>
      <div className={`relative overflow-hidden ${imageClassName}`}>
        <Image
          src={imageSrc} 
          alt={imageAlt} 
          width={1280}
          height={720}
          sizes={imageSizes}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={(_e) => {
            if (!imageError && imageFallback) {
              setImageError(true);
            }
          }}
        />
        {imageOverlay}
      </div>
      <div className="p-6 flex flex-col flex-1">
        {children}
      </div>
      {footer && (
        <div className="px-6 pb-6">
          {footer}
        </div>
      )}
    </>
  );
  
  return (
    <Card 
      hoverable={hoverable} 
      href={href}
      padding="none" 
      className={`flex flex-col h-full ${className}`}
    >
      {content}
    </Card>
  );
}

/**
 * Stats card (for dashboards, metrics)
 */
export function StatsCard({
  title,
  value,
  icon: Icon,
  trend,
  trendLabel,
  variant = 'default',
  className = ''
}) {
  return (
    <Card variant={variant} padding="sm" className={`[container-type:inline-size] ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm text-gray-600 mb-1">{title}</p>
          <p className="text-3xl font-bold text-gray-900">{value}</p>
          {trend && (
            <p className={`text-sm mt-1 ${trend > 0 ? 'text-green-600' : 'text-red-600'}`}>
              {trend > 0 ? '↑' : '↓'} {Math.abs(trend)}% {trendLabel}
            </p>
          )}
        </div>
        {Icon && (
          <div aria-hidden="true" className="hidden shrink-0 rounded-lg bg-blue-50 p-3 [@container(min-width:15rem)]:block">
            <Icon className="h-8 w-8 text-blue-600" />
          </div>
        )}
      </div>
    </Card>
  );
}
