import React from 'react';

interface CategoryButtonProps {
    category: {
        id: string | number;
        name: string;
        icon?: string;
        sort_order: number;
    };
    isActive: boolean;
    productsCount: number;
    onClick: () => void;
}

export function CategoryButton({ category, isActive, productsCount, onClick }: CategoryButtonProps) {
    return (
        <button
            onClick={onClick}
            className={`
 w-full text-left px-4 py-3 rounded-xl transition-all duration-200 group flex items-center justify-between mb-1
 ${isActive
                    ? 'bg-bloom-600 text-white shadow-md transform scale-[1.02]'
                    : 'text-text-secondary hover:bg-background-secondary-default hover:text-text-primary'
                }
            `}
        >
            <div className="flex items-center gap-3 overflow-hidden">
                <span className={`text-xl transition-transform ${isActive ? 'scale-110' : 'grayscale group-hover:grayscale-0'}`}>
                    {category.icon || '📦'}
                </span>
                <span className={`font-semibold text-xs truncate ${isActive ? 'text-white' : ''}`}>
                    {category.name}
                </span>
            </div>

            {productsCount > 0 && (
                <span className={`
 text-xs font-semibold px-1.5 py-0.5 rounded-full min-w-[20px] text-center
 ${isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-background-secondary-default text-text-secondary group-hover:bg-background-tertiary-default'
                    }
                `}>
                    {productsCount}
                </span>
            )}
        </button>
    );
}
