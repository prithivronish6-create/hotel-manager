import React, { useEffect, useState } from 'react';
import type { DishItem } from '../types/hotel';

interface DishVisualProps {
  dish: DishItem;
  className?: string;
}

// Unique, high-clarity custom culinary SVG plates for dishes beyond the 6 generated food photographs
function renderUniqueIllustration(key: string): React.ReactNode {
  switch (key) {
    case 'plain_roast':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#2A4A2E" />
          <ellipse cx="200" cy="158" rx="160" ry="118" fill="#C9A255" opacity="0.22" />
          {/* Banana leaf base */}
          <path d="M40 160 Q200 72 360 155 Q205 245 40 160 Z" fill="#3B8242" />
          <path d="M45 160 L355 156" stroke="#64A861" strokeWidth="3" />
          {/* Crisp golden plain roast cone */}
          <polygon points="88,185 305,102 275,205" fill="#D4953A" />
          <polygon points="105,178 292,110 268,188" fill="#E3AD54" />
          {/* Chutney bowls */}
          <circle cx="115" cy="96" r="28" fill="#D8D2C5" />
          <circle cx="115" cy="96" r="22" fill="#F8F5EE" />
          <circle cx="185" cy="84" r="25" fill="#D8D2C5" />
          <circle cx="185" cy="84" r="20" fill="#C94B2B" />
          <circle cx="290" cy="224" r="30" fill="#B68B45" />
          <circle cx="290" cy="224" r="24" fill="#9E5617" />
        </svg>
      );
    case 'ghee_podi_dosa':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#3B2618" />
          <ellipse cx="200" cy="162" rx="158" ry="110" fill="#B8873D" />
          <ellipse cx="200" cy="160" rx="145" ry="96" fill="#2F6E35" />
          {/* Tall roasted podi dosa */}
          <polygon points="75,200 300,72 320,175" fill="#B56522" />
          <polygon points="95,190 296,82 290,158" fill="#D68033" />
          {/* Red podi spice speckles */}
          <g fill="#7A2411">
            <circle cx="165" cy="150" r="3" /><circle cx="200" cy="135" r="3.5" />
            <circle cx="235" cy="128" r="2.8" /><circle cx="260" cy="142" r="3" />
            <circle cx="185" cy="164" r="2.5" /><circle cx="225" cy="156" r="3" />
            <circle cx="250" cy="115" r="2.6" /><circle cx="150" cy="168" r="2.5" />
          </g>
          {/* Ghee gloss */}
          <ellipse cx="210" cy="140" rx="45" ry="14" fill="#FFE28F" opacity="0.28" transform="rotate(-22 210 140)" />
          <circle cx="108" cy="100" r="26" fill="#C9A255" /><circle cx="108" cy="100" r="20" fill="#F9F6EE" />
          <circle cx="304" cy="216" r="28" fill="#C9A255" /><circle cx="304" cy="216" r="22" fill="#8C4313" />
        </svg>
      );
    case 'onion_oothappam':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EFE6D8" />
          <circle cx="200" cy="152" r="126" fill="#C4C9CE" />
          <circle cx="200" cy="152" r="112" fill="#3B8140" />
          {/* Thick oothappam disc */}
          <circle cx="195" cy="155" r="78" fill="#D4A659" />
          <circle cx="195" cy="155" r="68" fill="#E8C988" />
          {/* Chopped pink onions, green chilies & coriander */}
          <g fill="#B34F73" opacity="0.88">
            <rect x="155" y="128" width="12" height="8" rx="3" transform="rotate(15 155 128)" />
            <rect x="200" y="120" width="14" height="8" rx="3" transform="rotate(-20 200 120)" />
            <rect x="225" y="158" width="13" height="8" rx="3" transform="rotate(30 225 158)" />
            <rect x="172" y="176" width="14" height="8" rx="3" transform="rotate(-10 172 176)" />
            <rect x="196" y="150" width="11" height="8" rx="3" />
          </g>
          <g fill="#2C6B2E">
            <circle cx="184" cy="138" r="5" /><circle cx="218" cy="144" r="4" />
            <circle cx="164" cy="160" r="5" /><circle cx="212" cy="182" r="4.5" />
          </g>
          <circle cx="315" cy="100" r="26" fill="#CFD4D9" /><circle cx="315" cy="100" r="21" fill="#F8F5EE" />
          <circle cx="315" cy="202" r="26" fill="#CFD4D9" /><circle cx="315" cy="202" r="21" fill="#C4531B" />
        </svg>
      );
    case 'rava_dosa':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#2A2018" />
          <ellipse cx="200" cy="152" rx="156" ry="112" fill="#2F6E35" />
          {/* Lacy golden rava crepe */}
          <path d="M72 150 Q140 70 250 86 Q340 110 318 188 Q220 240 110 212 Z" fill="#C98A3A" />
          <g fill="#2F6E35">
            <circle cx="145" cy="135" r="7" /><circle cx="195" cy="118" r="6" />
            <circle cx="255" cy="130" r="8" /><circle cx="170" cy="172" r="6" />
            <circle cx="230" cy="178" r="7" /><circle cx="280" cy="160" r="5" />
          </g>
          {/* Peppercorns & cashews */}
          <g fill="#221610">
            <circle cx="160" cy="150" r="3" /><circle cx="218" cy="145" r="3" /><circle cx="242" cy="112" r="3" />
          </g>
          <ellipse cx="205" cy="160" rx="8" ry="4" fill="#F2D49C" transform="rotate(24 205 160)" />
          <ellipse cx="140" cy="166" rx="8" ry="4" fill="#F2D49C" transform="rotate(-18 140 166)" />
        </svg>
      );
    case 'podi_idli':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EFE7DA" />
          <circle cx="200" cy="152" r="118" fill="#B58B43" />
          <circle cx="200" cy="152" r="106" fill="#2E6B33" />
          {/* 7 mini podi-coated button idlis */}
          {[
            [155, 128], [200, 114], [245, 128], [148, 168], [195, 156], [242, 168], [196, 198],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <circle cx={cx} cy={cy} r="24" fill="#D2722B" />
              <circle cx={cx - 3} cy={cy - 4} r="17" fill="#E69349" />
              <circle cx={cx + 5} cy={cy + 3} r="3" fill="#7D290D" />
              <circle cx={cx - 6} cy={cy + 4} r="2.2" fill="#2E6B33" />
            </g>
          ))}
        </svg>
      );
    case 'sambar_idli':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#3B2B1E" />
          <circle cx="200" cy="152" r="112" fill="#BFA054" />
          {/* Deep sambar pool */}
          <circle cx="200" cy="152" r="98" fill="#B65B17" />
          <circle cx="200" cy="152" r="88" fill="#CE6D1E" />
          {/* Two floating soft idlis */}
          <ellipse cx="164" cy="146" rx="48" ry="42" fill="#FAF6EE" />
          <ellipse cx="238" cy="166" rx="46" ry="40" fill="#F2EDE1" />
          {/* Coriander & ghee float */}
          <g fill="#2F7A33">
            <circle cx="152" cy="112" r="6" /><circle cx="242" cy="108" r="5" /><circle cx="176" cy="202" r="6" />
          </g>
          <ellipse cx="204" cy="128" rx="14" ry="8" fill="#F9D566" opacity="0.55" />
        </svg>
      );
    case 'paruppu_vadai':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#2D4A31" />
          <rect x="44" y="54" width="312" height="192" rx="16" fill="#468C49" opacity="0.55" />
          {[
            [140, 148], [218, 130], [255, 182], [176, 198],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <ellipse cx={cx} cy={cy} rx="50" ry="38" fill="#A65E1A" />
              <ellipse cx={cx} cy={cy - 4} rx="45" ry="33" fill="#C97E2A" />
              <circle cx={cx - 12} cy={cy - 6} r="3.5" fill="#7A3E0A" />
              <circle cx={cx + 15} cy={cy - 2} r="3.5" fill="#F2D498" />
              <circle cx={cx} cy={cy + 8} r="3" fill="#2F6E32" />
            </g>
          ))}
        </svg>
      );
    case 'rava_kichadi':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EAE0D1" />
          <circle cx="200" cy="154" r="106" fill="#C89B3C" />
          <circle cx="200" cy="154" r="94" fill="#E8B93D" />
          {/* Carrots, peas & cashews */}
          <g fill="#D9531E">
            <rect x="155" y="128" width="12" height="10" rx="2" /><rect x="225" y="140" width="12" height="10" rx="2" />
            <rect x="190" y="185" width="12" height="10" rx="2" />
          </g>
          <g fill="#3E8A38">
            <circle cx="185" cy="130" r="6" /><circle cx="215" cy="175" r="6" /><circle cx="158" cy="170" r="6" />
          </g>
          <ellipse cx="202" cy="152" rx="12" ry="7" fill="#F9E4B0" transform="rotate(-15 202 152)" />
        </svg>
      );
    case 'appam':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#293842" />
          {/* Lacy bowl appam */}
          <circle cx="168" cy="155" r="88" fill="#D5B274" />
          <circle cx="168" cy="155" r="76" fill="#EFE0BD" />
          <circle cx="168" cy="155" r="46" fill="#FCFBF6" />
          {/* Coconut milk bowl */}
          <circle cx="304" cy="156" r="56" fill="#C49A42" />
          <circle cx="304" cy="156" r="48" fill="#FAF8F4" />
          <circle cx="294" cy="146" r="4" fill="#5A3921" />
          <circle cx="316" cy="166" r="3" fill="#5A3921" />
        </svg>
      );
    case 'parotta':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#3B261A" />
          <ellipse cx="200" cy="155" rx="154" ry="104" fill="#2F6E35" />
          {/* Layered golden parottas */}
          <circle cx="145" cy="152" r="62" fill="#E3BF84" />
          <path d="M100 142 Q145 124 190 142 M95 162 Q145 144 195 162 M110 182 Q145 166 180 182" stroke="#B37D36" strokeWidth="5" fill="none" />
          <circle cx="205" cy="176" r="56" fill="#ECC98F" />
          <path d="M160 166 Q205 148 250 166 M165 186 Q205 168 245 186" stroke="#B37D36" strokeWidth="4.5" fill="none" />
          {/* Salna kurma bowl */}
          <circle cx="298" cy="122" r="42" fill="#CFD4D9" />
          <circle cx="298" cy="122" r="35" fill="#B6551B" />
        </svg>
      );
    case 'idiyappam':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EAE2D6" />
          <ellipse cx="200" cy="152" rx="145" ry="102" fill="#387D3E" />
          {/* Three lacy white string-hopper nests */}
          {[
            [132, 134], [218, 128], [174, 186],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <circle cx={cx} cy={cy} r="44" fill="#FCFBF7" />
              <circle cx={cx} cy={cy} r="32" fill="none" stroke="#E0D8C8" strokeWidth="4" strokeDasharray="8 4" />
              <circle cx={cx} cy={cy} r="18" fill="none" stroke="#E0D8C8" strokeWidth="3.5" strokeDasharray="6 3" />
            </g>
          ))}
          <circle cx="305" cy="186" r="36" fill="#C49A42" />
          <circle cx="305" cy="186" r="29" fill="#D48D3B" />
        </svg>
      );
    case 'lemon_rice':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EFE7DA" />
          <circle cx="200" cy="152" r="110" fill="#C29A45" />
          <circle cx="200" cy="152" r="98" fill="#F2C938" />
          {/* Peanuts & curry leaves */}
          <g fill="#7A3E18">
            <ellipse cx="165" cy="128" rx="8" ry="5" /><ellipse cx="222" cy="164" rx="8" ry="5" />
            <ellipse cx="195" cy="192" rx="8" ry="5" /><ellipse cx="238" cy="118" rx="7" ry="4" />
          </g>
          <g fill="#2A6D2E">
            <ellipse cx="152" cy="168" rx="10" ry="5" transform="rotate(28 152 168)" />
            <ellipse cx="204" cy="134" rx="10" ry="5" transform="rotate(-18 204 134)" />
          </g>
          {/* Lemon wedge */}
          <path d="M276 80 A36 36 0 0 1 322 128 L276 128 Z" fill="#FFE866" stroke="#D1A600" strokeWidth="4" />
        </svg>
      );
    case 'curd_rice':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#E6EEF2" />
          <circle cx="200" cy="152" r="108" fill="#BFC7CC" />
          <circle cx="200" cy="152" r="96" fill="#FCFCFA" />
          {/* Ruby pomegranate jewels */}
          <g fill="#B81D3A">
            <circle cx="176" cy="132" r="6" /><circle cx="218" cy="126" r="6" />
            <circle cx="195" cy="158" r="6.5" /><circle cx="228" cy="168" r="5.5" />
            <circle cx="164" cy="172" r="6" /><circle cx="200" cy="190" r="6" />
          </g>
          <g fill="#2C7032">
            <ellipse cx="192" cy="116" rx="9" ry="4" /><ellipse cx="156" cy="144" rx="8" ry="4" />
          </g>
        </svg>
      );
    case 'sambar_rice':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#3B291C" />
          <circle cx="200" cy="154" r="108" fill="#C49A42" />
          <circle cx="200" cy="154" r="96" fill="#C86A1B" />
          {/* Drumstick & ghee */}
          <rect x="148" y="138" width="46" height="10" rx="5" fill="#4A7A2C" transform="rotate(-18 148 138)" />
          <circle cx="228" cy="168" r="12" fill="#E85A26" />
          <circle cx="196" cy="182" r="9" fill="#FAF0CA" opacity="0.6" />
          <ellipse cx="214" cy="126" rx="18" ry="8" fill="#F9DA6B" opacity="0.45" />
        </svg>
      );
    case 'tomato_rice':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#F2E6DE" />
          <circle cx="200" cy="154" r="108" fill="#BFC4C9" />
          <circle cx="200" cy="154" r="96" fill="#C84020" />
          <g fill="#F6D8A4">
            <ellipse cx="176" cy="134" rx="9" ry="5" /><ellipse cx="224" cy="164" rx="9" ry="5" />
          </g>
          <g fill="#327834">
            <circle cx="202" cy="128" r="7" /><circle cx="164" cy="176" r="6" /><circle cx="218" cy="192" r="6" />
          </g>
        </svg>
      );
    case 'masala_chai':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#402C1E" />
          {/* Traditional glass tea cup */}
          <ellipse cx="200" cy="238" rx="90" ry="18" fill="#2A1B12" />
          <path d="M142 96 L258 96 L242 226 L158 226 Z" fill="#D8E0E6" opacity="0.88" />
          <path d="M148 118 L252 118 L238 220 L162 220 Z" fill="#B36D35" />
          <ellipse cx="200" cy="118" rx="52" ry="12" fill="#E8C294" />
          {/* Steam wisps */}
          <path d="M180 78 Q170 58 184 40 M216 74 Q228 54 214 36" stroke="#F8F0E0" strokeWidth="4" fill="none" opacity="0.65" strokeLinecap="round" />
        </svg>
      );
    case 'sukku_coffee':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#2D231B" />
          <ellipse cx="200" cy="228" rx="88" ry="20" fill="#B88732" />
          <path d="M144 102 L256 102 L242 214 L158 214 Z" fill="#C99A3B" />
          <ellipse cx="200" cy="102" rx="56" ry="14" fill="#3B1F0F" />
          <path d="M172 100 Q200 94 228 100" stroke="#7A4922" strokeWidth="3" fill="none" />
          {/* Ginger root accent */}
          <ellipse cx="294" cy="212" rx="26" ry="14" fill="#C49A62" />
        </svg>
      );
    case 'bajji':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#2C4A2F" />
          <ellipse cx="200" cy="156" rx="146" ry="96" fill="#468A47" opacity="0.55" />
          {[
            [135, 160, -18], [202, 148, 8], [268, 168, 22],
          ].map(([cx, cy, rot], i) => (
            <ellipse key={i} cx={cx} cy={cy} rx="64" ry="26" fill="#C77B1D" transform={`rotate(${rot} ${cx} ${cy})`} />
          ))}
          <circle cx="110" cy="84" r="24" fill="#F8F5EE" />
        </svg>
      );
    case 'bonda':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EFE7DA" />
          <circle cx="200" cy="156" r="108" fill="#2F6E35" />
          {[
            [156, 134], [242, 136], [198, 186],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <circle cx={cx} cy={cy} r="44" fill="#BA6F1F" />
              <circle cx={cx - 8} cy={cy - 10} r="30" fill="#D48832" />
            </g>
          ))}
        </svg>
      );
    case 'kesari':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#3B2316" />
          <circle cx="200" cy="154" r="104" fill="#C99A3B" />
          <circle cx="200" cy="154" r="92" fill="#E87D1E" />
          <circle cx="200" cy="154" r="76" fill="#F59B23" />
          {/* Roasted cashews & saffron strands */}
          <ellipse cx="182" cy="138" rx="14" ry="8" fill="#FAE4B4" transform="rotate(-24 182 138)" />
          <ellipse cx="222" cy="164" rx="14" ry="8" fill="#FAE4B4" transform="rotate(18 222 164)" />
          <circle cx="198" cy="152" r="7" fill="#6E2E14" />
        </svg>
      );
    case 'payasam':
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#E8F0EB" />
          <circle cx="200" cy="154" r="104" fill="#C99A3B" />
          <circle cx="200" cy="154" r="92" fill="#FAF7EE" />
          <g fill="#E3DAC8">
            <rect x="164" y="132" width="22" height="10" rx="4" transform="rotate(16 164 132)" />
            <rect x="210" y="162" width="24" height="10" rx="4" transform="rotate(-20 210 162)" />
          </g>
          <circle cx="200" cy="144" r="5" fill="#4A7A2E" />
          <ellipse cx="176" cy="180" rx="11" ry="6" fill="#D4A64A" />
        </svg>
      );
    case 'murukku':
    default:
      return (
        <svg viewBox="0 0 400 300" className="w-full h-full">
          <rect width="400" height="300" fill="#EFE7DA" />
          <circle cx="200" cy="154" r="112" fill="#C99A3B" />
          <circle cx="200" cy="154" r="100" fill="#2F6E35" />
          {[
            [156, 134], [244, 146], [190, 192],
          ].map(([cx, cy], i) => (
            <g key={i} fill="none" stroke="#DFB15E" strokeWidth="11" strokeLinecap="round">
              <circle cx={cx} cy={cy} r="36" strokeDasharray="16 8" />
              <circle cx={cx} cy={cy} r="22" />
              <circle cx={cx} cy={cy} r="8" />
            </g>
          ))}
        </svg>
      );
  }
}

export const DishVisual: React.FC<DishVisualProps> = ({ dish, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [dish.image]);

  if (dish.image && !imgFailed) {
    return (
      <div className={`relative w-full aspect-[4/3] overflow-hidden bg-[#261E18] ${className}`}>
        <img
          src={dish.image}
          alt={`${dish.nameEn} — ${dish.nameTa}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div className={`relative w-full aspect-[4/3] overflow-hidden bg-[#EAE2D6] ${className}`}>
      {renderUniqueIllustration(dish.illustrationKey || 'plain_roast')}
    </div>
  );
};
