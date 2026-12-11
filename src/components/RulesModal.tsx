import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#321E14]/55"
    >
      <div className="w-full max-w-xl bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl p-6 sm:p-8 max-h-[88vh] overflow-y-auto text-[#321E14]">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#321E14]/20">
          <h2 id="rules-title" className="font-display text-2xl font-extrabold text-[#321E14]">
            Luật chơi Cờ Cá Ngựa truyền thống
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn luật chơi"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#321E14] hover:bg-[#FAD282] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm sm:text-[15px] leading-relaxed text-[#4C3427]">
          <div>
            <h3 className="font-display font-bold text-base text-[#321E14]">
              1. Xuất quân (Ra chuồng)
            </h3>
            <p className="mt-1">
              Mỗi người có 4 chiến mã trong chuồng. Để đưa một ngựa ra ô xuất phát, bạn cần tung được mặt{' '}
              <strong className="text-[#321E14]">1</strong> hoặc{' '}
              <strong className="text-[#321E14]">6</strong> (ở chế độ 2 xúc xắc, tung được{' '}
              <strong className="text-[#321E14]">Bộ đôi</strong> như 2-2, 3-3... cũng được ra quân!).
            </p>
          </div>

          <div>
            <h3 className="font-display font-bold text-base text-[#321E14]">
              2. Thưởng thêm lượt
            </h3>
            <p className="mt-1">
              Ở chế độ 2 xúc xắc: tung được <strong className="text-[#321E14]">Bộ đôi</strong> hoặc cặp{' '}
              <strong className="text-[#321E14]">1 &amp; 6</strong> sẽ được thưởng thêm 1 lượt tung (tối đa 2 lần liên tiếp). Ở chế độ 1 xúc xắc: tung được <strong className="text-[#321E14]">1</strong> hoặc <strong className="text-[#321E14]">6</strong> sẽ có thêm lượt.
            </p>
          </div>

          <div>
            <h3 className="font-display font-bold text-base text-[#321E14]">
              3. Cấm nhảy cóc &amp; Đá ngựa
            </h3>
            <p className="mt-1">
              Chiến mã di chuyển theo chiều kim đồng hồ và <strong className="text-[#321E14]">không được nhảy qua đầu</strong> ngựa khác (kể cả ngựa mình hay đối thủ). Nếu bạn dừng lại đúng ô có ngựa đối thủ, bạn sẽ{' '}
              <strong className="text-[#F15F57]">Đá ngựa</strong> đối thủ bay thẳng về chuồng!
            </p>
          </div>

          <div>
            <h3 className="font-display font-bold text-base text-[#321E14]">
              4. Về cửa chuồng &amp; Lên chuồng (1 → 6)
            </h3>
            <p className="mt-1">
              Sau một vòng bàn cờ, ngựa phải dừng vừa khít tại ô <strong className="text-[#321E14]">Cửa chuồng</strong> của mình (không được đi lố). Từ cửa chuồng, tung số nào thì ngựa vào thẳng ô số đó từ <strong className="text-[#321E14]">1 đến 6</strong> (miễn không vướng ngựa mình). Khi đã vào chuồng, ngựa tiến từng nấc bằng đúng số kế tiếp (ví dụ đang ở ô 3 cần tung tổng bằng 4 để lên ô 4).
            </p>
          </div>

          <div>
            <h3 className="font-display font-bold text-base text-[#321E14]">
              5. Điều kiện thắng
            </h3>
            <p className="mt-1">
              Ai đưa đủ cả 4 ngựa xếp đầy vào 4 ô cao nhất trong chuồng (<strong className="text-[#321E14]">3, 4, 5, 6</strong>) trước sẽ giành chiến thắng!
            </p>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-[#321E14]/20 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-6 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-bold text-sm hover:bg-[#DF4E46] transition-colors cursor-pointer"
          >
            Đã hiểu, vào bàn cờ
          </button>
        </div>
      </div>
    </div>
  );
};
