import React from 'react';
import { User, X, Cpu } from 'lucide-react';
import { UserProfile } from '../types';

export type NavTab = 'profile' | 'myLibrary' | 'recents' | 'new' | 'allLibraries' | 'settings' | 'chat';

interface SidebarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  currentUser: UserProfile;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  currentUser,
  onCloseMobile,
}) => {
  const navItems: { id: NavTab; label: string }[] = [
    { id: 'profile', label: 'My profile' },
    { id: 'myLibrary', label: 'My library' },
    { id: 'recents', label: 'Recents' },
    { id: 'new', label: 'New' },
    { id: 'allLibraries', label: 'All libraries' },
    { id: 'settings', label: 'Settings' },
  ];

  const handleNavClick = (tab: NavTab) => {
    onSelectTab(tab);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  return (
    <aside className="w-56 sm:w-60 shrink-0 border-r border-gray-400 flex flex-col justify-between p-3 select-none bg-white/95 sm:bg-white/80 h-full overflow-y-auto">
      {/* Top Profile Header */}
      <div>
        <div className="flex items-center justify-between">
          <div
            onClick={() => handleNavClick('profile')}
            className="flex items-center gap-3 cursor-pointer group p-1 rounded-lg hover:bg-black/5 transition flex-1 min-w-0"
            title="Click to view and edit profile"
          >
            <div className="w-11 h-11 rounded-full bg-gray-500/80 overflow-hidden flex items-center justify-center border-2 border-white shadow-xs shrink-0">
              {currentUser.avatarUrl ? (
                <img src={currentUser.avatarUrl} alt={currentUser.fullName} className="w-full h-full object-cover" />
              ) : (
                <User className="w-6 h-6 text-gray-200 fill-gray-200" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h4 className="text-xs sm:text-sm font-bold text-gray-900 truncate group-hover:text-blue-700 transition">
                  {currentUser.fullName}
                </h4>
                {currentUser.role === 'admin' && (
                  <span className="text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded border border-amber-300">
                    ADMIN
                  </span>
                )}
              </div>
              <span className="text-[10px] text-gray-500 block truncate">
                {currentUser.role === 'admin' ? 'Administrator • Full Access' : 'Online • 7-day session'}
              </span>
            </div>
          </div>

          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 text-gray-500 hover:text-gray-900 rounded-md"
              title="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Horizontal Divider */}
        <div className="w-full h-[1px] bg-gray-400 my-3" />

        {/* Main Navigation Buttons */}
        <nav className="space-y-2">
          {navItems.map(item => {
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`w-full py-2 px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-150 text-center shadow-xs cursor-pointer ${
                  isActive
                    ? 'bg-[#7a9ec7] text-white shadow-inner font-bold'
                    : 'bg-[#d8d8d8] hover:bg-[#cecece] text-gray-800 hover:text-gray-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Footer Area of Sidebar reaching the bottom */}
      <div className="pt-3 border-t border-gray-300/80 mt-auto">
        <div className="flex items-center justify-between text-[10px] text-gray-500 font-medium px-1">
          <span className="flex items-center gap-1">
            <Cpu className="w-3 h-3 text-blue-600" />
            CompShare Core
          </span>
          <span className="text-gray-400">v1.0 Ready</span>
        </div>
      </div>
    </aside>
  );
};
