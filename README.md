# Element Armor: Hào Quang Giáp

Game hành động màn hình ngang (beat 'em up) sci‑fi viết bằng Phaser 3, TypeScript và Vite.
Chọn một trong bảy chiến binh, thử giáp Nguyên Bản hoặc Huyền Thoại, rồi vượt năm chiến trường
để đối đầu Archon Zero. Có thể chơi cùng bạn trên một máy hoặc đấu tay đôi.

## Chạy

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + build vào dist/
```

Deploy Vercel: framework Vite, build `npm run build`, output `dist` (đã cấu hình trong `vercel.json`).

## Chế độ

- **Chiến dịch** — Thành Phố Neon → Phòng Thí Nghiệm Ngầm → Pháo Đài Dung Nham → Quỹ Đạo Tan Vỡ → Lõi Hư Không.
  Mỗi màn có ba đợt. Tiến sang khu kế tiếp khi HUD hiện “TIẾN LÊN”.
- **Đồng đội** — Hai người cùng vượt chiến dịch. Người gục ngã tự hồi sinh sau 8 giây nếu đồng đội còn sống.
- **Đối kháng** — Đấu với người chơi khác hoặc bot. Mỗi hiệp 99 giây, thắng hai hiệp để kết thúc trận.
- **Vô tận**, **Liên đấu trùm** và **Hằng ngày** — Các thử thách riêng, chọn trực tiếp từ sảnh.
- **Khe Nứt** — Năm đợt trong Đền Khe Nứt. Chọn khế ước sau đợt 1 và 3 để đổi một chỉ số lấy lợi thế khác. Vùng an toàn thu hẹp dần, khe sét báo trước vị trí đánh, và Archon Zero xuất hiện ở đợt cuối. Điểm, đợt cao nhất và số lượt thắng lưu riêng.
- **Đột Kích Vành Đai** — Mở **Điều phối** trong sảnh hoặc nhấn **M**. Dùng **T** chọn Thường và **N** chọn Ác Mộng. Mỗi boss chuyển bộ chiêu ở khoảng 68% và 34% máu. Chiêu cuối có hai nhịp ở Thường và ba nhịp ở Ác Mộng. Hoàn thành mục tiêu, hạ boss rồi đứng trong cổng xanh để rút lui trước khi hết giờ. Kỷ lục và chiến lợi phẩm được lưu theo từng nhiệm vụ và độ khó. Bảng **Hợp đồng** ghi tiến độ PvE và trả thêm xu dùng ở Xưởng Giáp.
- **Võ đường** — Tập combo, đổi bia tập, đổi giáp và thử kỹ năng với năng lượng vô hạn.
- **Hành Trình Biên Giới** — Nhấn **B** ở sảnh. Chọn chiến binh và lõi xuất phát, rồi vượt bốn chặng liên tiếp. Tuyến hồi sức, tuyến tích năng lượng và tuyến nguy hiểm có phần thưởng khác nhau. Sau chặng hai có thể chốt chuyến để giữ xu. Vượt hết bốn chặng nhận thêm 75 xu và ghi kỷ lục riêng theo chiến binh.

Sau mỗi màn Chiến dịch và các mốc Vô Tận, lắp một lõi mới hoặc tăng cấp một lõi đang dùng.
Mỗi chiến binh có hai lõi riêng cho K và L. Cấp III mở thêm hiệu ứng chiêu, còn cộng hưởng tính theo số lõi cùng hệ ở mốc 2 và 4.
Trong Đột Kích, chọn lõi xuất kích ở Bảng Điều Phối rồi tăng cấp hoặc lắp lõi mới tại trạm trước boss.
Trong Võ đường, bấm **Lắp lõi** hoặc **F3** để thử cả ba cấp tự do.

Điểm có hệ số combo; kỷ lục lưu trong trình duyệt.

## Điều khiển

| | P1 | P2 |
|---|---|---|
| Di chuyển | A / D | ← / → |
| Nhảy (nhảy kép) | W / Space | ↑ |
| Lướt né (bất tử ngắn) | Shift / F | ↓ / Numpad 0 |
| Đánh thường (combo 3) | J | Numpad 1 / `,` |
| Kỹ năng 1 / 2 | K / L | Numpad 2, 3 / `.` `/` |
| Tuyệt kỹ (100 năng lượng) | U / I | Numpad 4 / `'` |
| Tạm dừng | P / Esc | |

Trên điện thoại có nút cảm ứng cho P1. Lướt đúng lúc quái tung đòn sẽ hồi lượt lướt
và mở một cửa sổ phản kích ngắn. Đòn đánh thường trúng mục tiêu trong cửa sổ này
gây thêm sát thương và phá thế mạnh hơn.

Trong menu tạm dừng có hai mức hiệu ứng **Đầy đủ** và **Tối ưu**. Cả hai đều giữ dấu báo đòn.

Ở sảnh, nhấn **C** để đổi giáp cho chiến binh đang chọn, hoặc mở **Chọn giáp** để xem từng bộ.
Nova Blade có **Nguyệt Kiếm Bạc**, Crimson Flare có **Giáp Lò Lam Hỏa**, và Void Reaper có **Kỵ Sĩ Huyết Nguyệt**.
Mỗi bộ có màn tung và hiệu ứng tuyệt kỹ riêng. Trong Võ đường, **F5** đổi giáp và **F2** bật năng lượng vô hạn để thử chiêu bằng **U**.

Trong Võ đường, dùng **1 / 2 / 3** hoặc các thẻ dưới sân để chọn nhanh Nova Blade, Crimson Flare hoặc Void Reaper
với bộ giáp mới. Chọn **Cận chiến**, **Tầm xa** hoặc **Phản xạ né** để đặt lại cự ly và hành vi của bia.
Phím **R** đặt lại lượt hiện tại. Kỷ lục combo theo bộ giáp được giữ khi bạn đổi lượt trong cùng buổi tập.

## Anh hùng

| Chiến binh | Vai trò | Kỹ năng 1 | Kỹ năng 2 | Tuyệt kỹ |
|---|---|---|---|---|
| Nova Blade | Kiếm Khách · Plasma | Ion Piercer | Rising Dragon | Nova Overdrive |
| Crimson Flare | Đấu Sĩ · Hỏa Ngục | Blazing Tackle | Volcanic Eruption | Crimson Meteor |
| Volt Sentinel | Tốc Biến · Lôi Thần | Volt Blink | Tesla Prison | Raijin Judgment |
| Emerald Phantom | Nhẫn Giả · Cuồng Phong | Tempest Chakram | Cyclone Ascent | Phantom Thousand Cuts |
| Obsidian Warden | Pháo Đài · Nham Thạch | Aegis Fortress | Tectonic Spires | Worldbreaker Wrath |
| Cryo Archon | Pháp Sư · Vĩnh Băng | Tri-Frost Volley | Absolute Zero | Eternal Permafrost |
| Void Reaper | Tử Thần · Hư Không | Singularity Well | Shadow Step Rift | Dimension Eclipse |

## Kẻ địch

- **Crawler** — lao vồ. **Horned Mutant** — đấm/húc, khó bị ngắt đòn. **Sky Hunter** — bay và bắn.
- **Aegis Elite** — khiên chặn đòn thường từ phía trước; đánh sau lưng hoặc dùng kỹ năng.
- **Abyssal Colossus** — dậm đất tạo sóng xung kích (nhảy qua), tia laser (nhảy kép/lướt), quật xúc tu, gọi Crawler; nổi giận dưới 50% máu.

Mọi đòn của kẻ địch đều có báo hiệu (nháy đỏ, dấu `!`, vạch cảnh báo).

## Cấu trúc

```
src/
  config/      constants, heroes (chỉ số + kỹ năng), content (quái, màn, nâng cấp)
  entities/    Actor (vật lý, trạng thái), Hero, Enemy (AI từng loại)
  systems/     controls (bàn phím + cảm ứng), skills, Fx (hiệu ứng), sfx (âm thanh WebAudio), assets
  scenes/      Boot, Menu, Game, UI (HUD + overlay)
  ui/          widgets (nút, nhóm nút điều hướng bằng phím)
scripts/build_sprites.py   làm sạch ảnh gốc → public/assets/game/
```

Sprite nguồn đã cắt nằm trong `public/assets/game/`. Game tải bản đóng gói WebP từ
`public/assets/atlases/`. Khi chỉnh sprite nguồn, tạo lại atlas và bảng ánh xạ:

```bash
pip install pillow numpy
python scripts/polish_and_pack_atlas.py
```
