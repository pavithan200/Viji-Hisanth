import React from 'react';
import { ItemId } from '../types/game';

interface IconProps {
  className?: string;
}

export const COIN_SPRITE_URL = '/assets/aistudio/Coin_4c447c50.webp';
export const DIAMOND_SPRITE_URL = '/assets/aistudio/Diamond_7dd43186.webp';

export const CoinIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <img
    src={COIN_SPRITE_URL}
    alt="Coins"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_1.5px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const DiamondIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <img
    src={DIAMOND_SPRITE_URL}
    alt="Diamonds"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_2px_rgba(52,32,6,0.45)] pointer-events-none select-none`}
  />
);

export const StarLevelIcon: React.FC<IconProps> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
    <path
      d="M22 3 L27.6 14.3 L40 16.1 L31 24.9 L33.1 37.3 L22 31.4 L10.9 37.3 L13 24.9 L4 16.1 L16.4 14.3 Z"
      fill="#2EA8F2"
      stroke="#0C4A7E"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <path
      d="M22 6.8 L26.6 16 L36.6 17.5 L29.4 24.5 L31.1 34.4 L22 29.7 L12.9 34.4 L14.6 24.5 L7.4 17.5 L17.4 16 Z"
      fill="#59C9FF"
    />
  </svg>
);

export const WHEAT_SPRITE_URL = '/assets/aistudio/Wheat_d61654bc.webp';
export const FIELD_SPRITE_URL = '/assets/aistudio/Field_c79c60e5.webp';
export const WHEAT_STAGE_URLS = [
  '/assets/aistudio/Wheat_Stage_1_5f39e4e5.webp',
  '/assets/aistudio/Wheat_Stage_2_80b6cc41.webp',
  '/assets/aistudio/Wheat_Stage_3_88cadc71.webp',
  '/assets/aistudio/Wheat_Stage_4_5f784e0d.webp',
] as const;
export const WHEAT_STAGE_5_URL = '/assets/aistudio/Wheat_Stage_5_efcd6871.webp';
export const CORN_SPRITE_URL = '/assets/aistudio/Corn_2a78c4b1.webp';
export const CORN_STAGE_URLS = [
  '/assets/aistudio/Corn_Stage_1_ad19bdf2.webp',
  '/assets/aistudio/Corn_Stage_2_63c0c974.webp',
  '/assets/aistudio/Corn_Stage_3_796d69a4.webp',
  '/assets/aistudio/Corn_Stage_4_dd783add.webp',
] as const;
export const CORN_STAGE_5_URL = '/assets/aistudio/Corn_Stage_5_6ffbdad1.webp';
export const SHOP_ICON_URL = '/assets/aistudio/Shop_Icon_c393f2ab.webp';
export const BARN_NOT_CONSTRUCTED_URL = '/assets/aistudio/Barn_Not_Constructed_9d4398c0.webp';
export const BARN_STAGE_1_URL = '/assets/aistudio/Barn_Stage_1_aa95a681.webp';
export const SILO_BROKEN_URL = '/assets/aistudio/Silo_Broken_0b702794.webp';
export const SILO_STAGE_1_URL = '/assets/aistudio/Silo_Stage1_dfb91124.webp';
export const PAINT_BRUSH_URL = '/assets/aistudio/paint_brush_cc12d1d7.png';
export const BARN_PANEL_BG_URL = '/assets/aistudio/2a10526a-b8bc-4f0e-ad38-bb6d45921610_95bff216.png';
export const CANCEL_BTN_URL = '/assets/aistudio/e0dcc23a-72ff-464e-b06f-1a110b5b5045_8c915f0a.png';
export const LEAFY_TREE_URL = '/assets/aistudio/Leafy_Tree_d4afc1d6.webp';
export const CHICKEN_COOP_URL = '/assets/aistudio/Chicken_Coop_55c54757_ab43ff27.png';
export const CHICKEN_URL = '/assets/aistudio/Chicken_0fe7f6d3.webp';
export const CHICKEN_WALKING_URL = '/assets/aistudio/Chicken_Walking_1184029d.webp';
export const CHICKEN_WALK_FRAME_URLS = [
  '/assets/aistudio/chicken_walk_01_59c0a066.png',
  '/assets/aistudio/chicken_walk_02_6a4a2f51.png',
  '/assets/aistudio/chicken_walk_03_e16d07ae.png',
  '/assets/aistudio/chicken_walk_04_561bfb3d.png',
  '/assets/aistudio/chicken_walk_05_4541dd51.png',
] as const;
export const CHICKEN_EATING_URL = '/assets/aistudio/Chicken_Eating_750dde42.webp';
export const CHICKEN_EATING_FRAME_URLS = [
  '/assets/aistudio/chicken_eating_01_9ac32d8e.png',
  '/assets/aistudio/chicken_eating_02_cdaa5d39.png',
  '/assets/aistudio/chicken_eating_03_d6533a72.png',
  '/assets/aistudio/chicken_eating_04_c876f015.png',
  '/assets/aistudio/chicken_eating_05_0274ff7e.png',
] as const;
export const CHICKEN_FULL_URL = '/assets/aistudio/Chicken_Full_69dab001.webp';
export const CHICKEN_FULL_FRAME_URLS = [
  '/assets/aistudio/chicken_full_01_a5cde38a.png',
  '/assets/aistudio/chicken_full_02_f531486b.png',
  '/assets/aistudio/chicken_full_03_ed78bcdf.png',
  '/assets/aistudio/chicken_full_04_4da59060.png',
  '/assets/aistudio/chicken_full_05_ad83cdae.png',
] as const;
export const CHICKEN_HUNGRY_URL = '/assets/aistudio/Chicken_Hungry_d8a26b3b.webp';
export const CHICKEN_HUNGRY_FRAME_URLS = [
  '/assets/aistudio/chicken_hungry_01_800ae5c5.png',
  '/assets/aistudio/chicken_hungry_02_678cb3d3.png',
  '/assets/aistudio/chicken_hungry_03_a822d071.png',
  '/assets/aistudio/chicken_hungry_04_2b67d091.png',
  '/assets/aistudio/chicken_hungry_05_ae2d82c7.png',
] as const;
export const CHICKEN_FEED_URL = '/assets/aistudio/Chicken_Feed_8464aaa2.webp';
export const CHICKEN_BASKET_URL = '/assets/aistudio/Chicken_Basket_a3a4cea9.webp';
export const EGG_URL = '/assets/aistudio/Egg_a69ca29d.webp';
export const SAW_URL = '/assets/aistudio/Saw_7d41072a.webp';
export const ROADSIDE_SHOP_URL = '/assets/aistudio/Roadside_Shop_5fc977d7.webp';
export const ROADSIDE_SHOP_CRATE_URL = '/assets/aistudio/Roadside_Shop_Crate_124417ea.webp';
export const NEWSPAPER_MAILBOX_URL = '/assets/aistudio/Newspaper_Mailbox_e5d6de45.webp';

export const WheatIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={WHEAT_SPRITE_URL}
    alt="Wheat"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_1.5px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const CornIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={CORN_SPRITE_URL}
    alt="Corn"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_1.5px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const BreadIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <path
      d="M6 25 C6 15 13 10 20 10 C27 10 34 15 34 25 C34 29.5 30 31 20 31 C10 31 6 29.5 6 25 Z"
      fill="#E59A3C"
      stroke="#6B340A"
      strokeWidth="2.3"
      strokeLinejoin="round"
    />
    <path
      d="M9 22 C10 15 14.5 12.5 20 12.5 C25.5 12.5 30 15 31 22 Z"
      fill="#F7C26B"
    />
    {/* Diagonal baker scores */}
    <path d="M13 15 L17 20 M19 14 L23 19.5 M25 15.5 L28.5 20" stroke="#9C4E12" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const CornbreadIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <path
      d="M8 23 L20 12 L33 21 L22 32 Z"
      fill="#F5C032"
      stroke="#784205"
      strokeWidth="2.3"
      strokeLinejoin="round"
    />
    <path d="M8 23 L8 28 L22 36 L33 26 L33 21 L22 32 Z" fill="#D98B14" stroke="#784205" strokeWidth="2.2" strokeLinejoin="round" />
    {/* Melted butter pat */}
    <rect x="17" y="18" width="7" height="5" rx="1.5" fill="#FFF7A8" stroke="#A66B07" strokeWidth="1.4" />
  </svg>
);

export const ScytheIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <path d="M10 33 L28 11" stroke="#6E3B16" strokeWidth="4.4" strokeLinecap="round" />
    <path d="M10 33 L28 11" stroke="#C47D3B" strokeWidth="2" strokeLinecap="round" />
    <path
      d="M27 11 C19 6 10 9 7 16 C14 14 21 14 27 15 Z"
      fill="#E2EEF8"
      stroke="#3B5368"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
  </svg>
);

export const BarnIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={BARN_STAGE_1_URL}
    alt="Barn"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_1.5px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const SiloIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={SILO_STAGE_1_URL}
    alt="Silo"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_1.5px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const BakeryIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <rect x="8" y="17" width="24" height="17" rx="2" fill="#E8C79B" stroke="#633814" strokeWidth="2.2" />
    <path d="M5 18 L10 9 L30 9 L35 18 Z" fill="#D64933" stroke="#5E190E" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M13 18 L15 9 M20 18 L20 9 M27 18 L25 9" stroke="#FFF5E1" strokeWidth="2.4" />
    <path d="M15 34 L15 25 C15 21 25 21 25 25 L25 34 Z" fill="#FF922B" stroke="#5E2808" strokeWidth="2" />
  </svg>
);

export const FeedMillIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <path d="M10 34 L13 14 L27 14 L30 34 Z" fill="#C98A4B" stroke="#5C3110" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M7 15 L20 6 L33 15 Z" fill="#468C3B" stroke="#1E4A16" strokeWidth="2.2" strokeLinejoin="round" />
    <circle cx="20" cy="24" r="6" fill="#F2C86B" stroke="#6E3F0D" strokeWidth="2" />
    <path d="M20 18 V30 M14 24 H26" stroke="#6E3F0D" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="20" cy="24" r="2" fill="#6E3F0D" />
  </svg>
);

export const OrderBoardIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <rect x="17" y="27" width="6" height="9" fill="#8C4E1C" stroke="#4D260A" strokeWidth="2" />
    <rect x="6" y="8" width="28" height="21" rx="3" fill="#C47835" stroke="#4D260A" strokeWidth="2.3" />
    <rect x="10" y="12" width="8" height="10" rx="1" fill="#FFF7DC" stroke="#8C5926" strokeWidth="1.4" />
    <rect x="21" y="13" width="9" height="11" rx="1" fill="#FFF7DC" stroke="#8C5926" strokeWidth="1.4" />
    <circle cx="14" cy="12" r="1.6" fill="#E03131" />
    <circle cx="25.5" cy="13" r="1.6" fill="#2F9E44" />
  </svg>
);

export const ShopIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={SHOP_ICON_URL}
    alt="Farm Shop"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_4px_8px_rgba(32,16,4,0.42)] pointer-events-none select-none`}
  />
);

export const PlotIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={FIELD_SPRITE_URL}
    alt="Farmland Plot"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1px_1.5px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const LeafyTreeIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={LEAFY_TREE_URL}
    alt="Leafy Tree"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(32,58,18,0.42)] pointer-events-none select-none`}
  />
);

export const ChickenCoopIcon: React.FC<IconProps> = ({ className = 'w-9 h-9' }) => (
  <img
    src={CHICKEN_COOP_URL}
    alt="Chicken Coop"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(64,34,10,0.42)] pointer-events-none select-none`}
  />
);

export const ChickenIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={CHICKEN_URL}
    alt="Chicken"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(64,34,10,0.42)] pointer-events-none select-none`}
  />
);

export const ChickenFeedIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={CHICKEN_FEED_URL}
    alt="Chicken Feed"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(64,34,10,0.42)] pointer-events-none select-none`}
  />
);

export const ChickenBasketIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={CHICKEN_BASKET_URL}
    alt="Egg Basket"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(64,34,10,0.42)] pointer-events-none select-none`}
  />
);

export const EggIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <img
    src={EGG_URL}
    alt="Fresh Egg"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(74,38,11,0.42)] pointer-events-none select-none`}
  />
);

export const SawIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={SAW_URL}
    alt="Saw"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(74,38,11,0.42)] pointer-events-none select-none`}
  />
);

export const RoadsideShopIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={ROADSIDE_SHOP_URL}
    alt="Roadside Shop"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const RoadsideCrateIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={ROADSIDE_SHOP_CRATE_URL}
    alt="Roadside Shop Crate"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(74,38,11,0.4)] pointer-events-none select-none`}
  />
);

export const NewspaperMailboxIcon: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <img
    src={NEWSPAPER_MAILBOX_URL}
    alt="Daily Dirt Mailbox"
    referrerPolicy="no-referrer"
    draggable={false}
    className={`${className} object-contain drop-shadow-[0_1.5px_2px_rgba(74,38,11,0.45)] pointer-events-none select-none`}
  />
);

export const ItemIcon: React.FC<{ itemId: ItemId; className?: string }> = ({
  itemId,
  className = 'w-7 h-7',
}) => {
  switch (itemId) {
    case 'wheat':
      return <WheatIcon className={className} />;
    case 'corn':
      return <CornIcon className={className} />;
    case 'bread':
      return <BreadIcon className={className} />;
    case 'cornbread':
      return <CornbreadIcon className={className} />;
    case 'chicken_feed':
      return <ChickenFeedIcon className={className} />;
    case 'egg':
      return <EggIcon className={className} />;
    case 'saw':
      return <SawIcon className={className} />;
  }
};
