from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, Table, TableStyle
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.utils import ImageReader
from pypdf import PdfReader
import html

ROOT=Path('/Users/hoangminhan/team_project')
OUT=ROOT/'output/pdf'
FONT=Path('/System/Library/Fonts/Supplemental')
for name,file in [('Body','Arial.ttf'),('Bold','Arial Bold.ttf'),('Italic','Arial Italic.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(FONT/file)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='Bold',italic='Italic')
W,H=595.276,841.89
NAVY=colors.HexColor('#102C43'); TEAL=colors.HexColor('#087F8C'); INK=colors.HexColor('#24394A'); MUTED=colors.HexColor('#526776'); LINE=colors.HexColor('#D5E1E8'); PALE=colors.HexColor('#EFF6F8')
REPO='https://github.com/minhan2005-noon/team_project'
PROD='https://teamproject-sand.vercel.app'
styles={}
for n,size,lead in [('body',9.3,13.2),('small',8,11.3),('tiny',7.2,10),('table',8.5,11.5),('label',9,12)]:
    styles[n]=ParagraphStyle(n,fontName='Body',fontSize=size,leading=lead,textColor=INK,spaceAfter=0)
styles['heading']=ParagraphStyle('heading',fontName='Bold',fontSize=12,leading=15,textColor=NAVY)

def para(c,t,x,y,w,style='body'):
    p=Paragraph(t,styles[style]); _,h=p.wrap(w,1000);p.drawOn(c,x,H-y-h);return y+h

def text(c,t,x,y,size=10,font='Body',color=INK):
    c.setFillColor(color);c.setFont(font,size);c.drawString(x,H-y-size*.78,t)

def rect(c,x,y,w,h,fill=PALE,stroke=None,r=5):
    c.setFillColor(fill);c.setStrokeColor(stroke or fill);c.roundRect(x,H-y-h,w,h,r,fill=1,stroke=bool(stroke))

def line(c,pts,color=LINE,width=.8):
    c.setStrokeColor(color);c.setLineWidth(width);p=c.beginPath();p.moveTo(pts[0][0],H-pts[0][1]);
    for x,y in pts[1:]:p.lineTo(x,H-y)
    c.drawPath(p)

def header(c,milestone,sub,page,total):
    rect(c,0,0,W,9,TEAL,r=0)
    text(c,'BẢN ĐỒ ĐIỂM NGẬP',34,27,9,'Bold',TEAL)
    text(c,milestone,34,48,25,'Bold',NAVY)
    text(c,sub,34,81,9,'Body',MUTED)
    line(c,[(34,804),(W-34,804)])
    text(c,'PHY10615  |  team_project  |  26/11/2026',34,817,7.6,color=MUTED)
    c.setFont('Body',7.6);c.drawRightString(W-34,H-817-6,f'{page} / {total}')

def section(c,num,title,y):
    rect(c,34,y,21,19,TEAL,r=4);text(c,num,39,y+5,9,'Bold',colors.white)
    text(c,title,63,y+2,12,'Bold',NAVY)

def table(c,rows,widths,x,y,fs='table',header=True):
    data=[[Paragraph(str(cell),styles[fs]) for cell in row] for row in rows]
    t=Table(data,colWidths=widths,hAlign='LEFT');style=[('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),4),('BOTTOMPADDING',(0,0),(-1,-1),4),('LINEBELOW',(0,0),(-1,-1),.4,LINE)]
    if header:style += [('BACKGROUND',(0,0),(-1,0),PALE)]
    t.setStyle(TableStyle(style));_,h=t.wrap(sum(widths),900);t.drawOn(c,x,H-y-h);return y+h

def link(c,label,url,x,y,w=525):
    return para(c,f'<link href="{url}" color="#087F8C">{html.escape(label)}</link>',x,y,w,'small')

def entity(c,x,y,w,title,fields,h):
    rect(c,x,y,w,h,colors.white,LINE)
    rect(c,x,y,w,20,PALE,r=4);text(c,title,x+7,y+6,8.2,'Bold',NAVY)
    para(c,fields,x+7,y+26,w-14,'tiny')

def core_erd(c,top):
    # Entity diagram matches the core reporting slice of the Prisma schema.
    u=(40,top,140);r=(258,top,297)
    entity(c,*u,'User','<b>PK</b> id<br/>name, email <b>UQ</b>',71)
    entity(c,*r,'FloodReport','<b>PK</b> id · <b>FK</b> userId → User.id<br/>latitude, longitude, address<br/>waterLevelCm, photoUrl, description<br/>createdAt, updatedAt, status, resolvedAt',104)
    entity(c,40,top+115,140,'Session','<b>PK</b> id · <b>FK</b> userId<br/>token <b>UQ</b>, expiresAt',66)
    entity(c,40,top+203,140,'Account','<b>PK</b> id · <b>FK</b> userId<br/>providerId, password (hash)',66)
    entity(c,258,top+149,174,'ReportVerification','<b>PK/FK</b> (reportId, userId)<br/>verdict ∈ {DUNG, SAI}<br/>createdAt',80)
    entity(c,447,top+149,108,'ReportPhoto','<b>PK/FK</b> reportId<br/>data, mime, hash',80)
    entity(c,258,top+250,297,'Verification (OTP)','<b>PK</b> id · identifier, value, expiresAt<br/>Better Auth quản lý mã và hạn sử dụng.',62)
    line(c,[(180,top+33),(258,top+33)],TEAL)
    text(c,'1',186,top+17,8,color=TEAL);text(c,'0..N',225,top+17,8,color=TEAL)
    line(c,[(70,top+71),(70,top+115)],TEAL);text(c,'1 : 0..N',80,top+88,7.4,color=TEAL)
    line(c,[(40,top+38),(27,top+38),(27,top+236),(40,top+236)],TEAL);text(c,'1 : 0..N',72,top+188,7.4,color=TEAL)
    line(c,[(180,top+52),(213,top+52),(213,top+188),(258,top+188)],TEAL);text(c,'1 : 0..N',215,top+170,7,color=TEAL)
    line(c,[(330,top+104),(330,top+149)],TEAL);text(c,'1 : 0..N',339,top+122,7.4,color=TEAL)
    line(c,[(500,top+104),(500,top+149)],TEAL);text(c,'1 : 0..1',506,top+122,7.4,color=TEAL)

stories=[
('01','Must','Là người dùng mới, tôi muốn đăng ký, đăng nhập để tham gia báo ngập bằng danh tính riêng.'),
('02','Must','Là người quên mật khẩu, tôi muốn nhận OTP qua email để khôi phục tài khoản.'),
('03','Must','Là người đi đường, tôi muốn xem bản đồ, lọc mức ngập và thời gian để chọn điểm cần chú ý.'),
('04','Must','Là người chứng kiến, tôi muốn gửi vị trí, mức nước, ảnh và mô tả để cộng đồng biết điểm ngập.'),
('05','Must','Là tác giả, tôi muốn xem, sửa hoặc xóa báo cáo của mình để cập nhật thông tin đúng.'),
('06','Must','Là người khác tại hiện trường, tôi muốn xem, tạo, đổi hoặc rút xác minh để đối chiếu báo cáo.'),
('07','Should','Là người đi đường, tôi muốn so sánh các tuyến với điểm ngập đã báo để cân nhắc lộ trình.'),
('08','Should','Là người đọc, tôi muốn thấy điểm tin cậy và ảnh trùng để đánh giá thông tin cộng đồng.'),
('09','Could','Là người cần đồ đi mưa, tôi muốn xem danh mục và giữ hàng tại điểm lấy mẫu để thử luồng hỗ trợ.'),
('10','Could','Là người mới, tôi muốn hỏi trợ lý về cách dùng và các điểm ngập để tra cứu nhanh.')]

def wire(c,x,y,w,title,kind):
    text(c,title,x,y,8.5,'Bold',NAVY);y+=17
    rect(c,x,y,w,139,colors.white,LINE,r=5)
    rect(c,x+1,y+1,w-2,18,PALE,r=3)
    text(c,'BẢN ĐỒ ĐIỂM NGẬP',x+8,y+6,6.2,'Bold')
    if kind==0:
        text(c,'Đăng nhập',x+12,y+31,9,'Bold')
        for off,tx in [(50,'Email'),(75,'Mật khẩu')]:
            rect(c,x+12,y+off,w-24,19,colors.white,LINE,r=2);text(c,tx,x+18,y+off+6,7,color=MUTED)
        rect(c,x+12,y+101,w-24,18,TEAL,r=3);text(c,'Đăng nhập',x+48,y+106,7,'Bold',colors.white)
        text(c,'Đăng ký / Quên mật khẩu',x+12,y+126,6.7,color=MUTED)
    elif kind==1:
        rect(c,x+8,y+27,59,101,PALE,r=2)
        text(c,'Lọc mức ngập',x+12,y+33,6.5,'Bold');text(c,'Địa điểm A',x+12,y+55,6.5);text(c,'20 cm · mới',x+12,y+67,6.2)
        text(c,'Đúng / Sai',x+12,y+86,6.2);text(c,'Sửa / Xóa',x+12,y+105,6.2)
        line(c,[(x+80,y+29),(x+90,y+64),(x+145,y+92)],LINE,3)
        line(c,[(x+78,y+112),(x+109,y+58),(x+145,y+40)],LINE,3)
        for dx,dy in [(97,68),(131,48),(121,101)]:
            c.setFillColor(TEAL);c.circle(x+dx,H-y-dy,3.3,fill=1,stroke=0)
        rect(c,x+77,y+116,w-87,13,TEAL,r=2);text(c,'+ Báo ngập',x+83,y+119,6,'Bold',colors.white)
    else:
        for off,tx in [(28,'Địa điểm + chọn trên bản đồ'),(54,'Mức nước  [ 20 ] cm'),(80,'Ảnh hiện trường / mô tả')]:
            rect(c,x+10,y+off,w-20,20,colors.white,LINE,r=2);text(c,tx,x+15,y+off+7,6.7)
        rect(c,x+10,y+109,w-20,18,TEAL,r=2);text(c,'Gửi báo cáo / Lưu thay đổi',x+20,y+114,6.6,'Bold',colors.white)

c=canvas.Canvas(str(OUT/'M1_De_xuat_Ban_do_diem_ngap.pdf'),pagesize=(W,H));c.setTitle('M1 - Đề xuất dự án Bản đồ điểm ngập');c.setAuthor('Nhóm team_project')
header(c,'M1 · Đề xuất dự án','Đề xuất 2 trang | Trước buổi 9 | Bám theo phạm vi lõi của team_project',1,2)
section(c,'1','Vấn đề, người dùng và phạm vi',105)
para(c,'Người đi xe máy, người giao hàng và cư dân đô thị cần biết đoạn đường đang ngập trước khi di chuyển. Thông tin truyền miệng dễ thiếu vị trí, mức nước và thời điểm. Dự án tập hợp báo cáo có tọa độ, ảnh và xác minh cộng đồng trên một bản đồ; thử nghiệm nội dung tại Quận 6, TP.HCM.',34,132,527)
para(c,'<b>Phạm vi lõi</b> gồm tài khoản, bản đồ và hai CRUD: báo cáo điểm ngập, xác minh báo cáo. Người dùng đăng nhập được đọc dữ liệu cộng đồng; quyền sửa/xóa gắn với chủ sở hữu. <b>Won’t ở bản đầu</b> gồm thanh toán và tự suy ra độ sâu từ ảnh.',34,191,527)
section(c,'2','10 user story theo MoSCoW',240)
rows=[['<b>ID</b>','<b>Ưu tiên</b>','<b>Nhu cầu và giá trị cho người dùng</b>']]+[[a,b,t] for a,b,t in stories]
end=table(c,rows,[30,53,444],34,266,fs='small')
assert end<606,end
section(c,'3','Wireframe 3 màn hình chính',end+17)
wy=end+45
for x,title,k in [(34,'A. Tài khoản',0),(214,'B. Bản đồ & chi tiết',1),(394,'C. Tạo / sửa báo cáo',2)]:wire(c,x,wy,167,title,k)
para(c,'Luồng chính  A → B → C → B. Từ chi tiết ở B, người khác xác minh; tác giả sửa hoặc xóa. Trên điện thoại, bản đồ ở trên và danh sách cuộn ở dưới.',34,wy+179,527,'small')
c.showPage()
header(c,'M1 · Thiết kế & tổ chức','ERD cho hai CRUD chính, phân công và kế hoạch dùng AI',2,2)
section(c,'4','ERD lõi và ràng buộc nghiệp vụ',105)
core_erd(c,135)
para(c,'<b>PK</b> khóa chính · <b>FK</b> khóa ngoại · <b>UQ</b> duy nhất. Mỗi người có tối đa một phiếu cho một báo cáo; tác giả không tự xác minh. Xóa báo cáo kéo theo ảnh và phiếu. OTP tách bảng xác minh ngập. ERD này tập trung phần lõi; shop, bình luận và audit là phần mở rộng trong repo.',34,459,527,'small')
section(c,'5','Phân vai trong nhóm',510)
roles=[['<b>Thành viên</b>','<b>Phụ trách</b>','<b>Đầu ra chịu trách nhiệm</b>'],['Ân','Frontend','Bản đồ, form báo cáo, xác minh, giao diện tài khoản.'],['Phát','Auth + Backend','Session, phân quyền sở hữu, API và kiểm tra dữ liệu.'],['Quân','Database','Prisma, migration, seed và ràng buộc quan hệ.'],['Tuấn','AI','Điểm tin cậy, cờ ảnh trùng và đánh giá kết quả.'],['Ngọc','Deploy + Môi trường','Biến môi trường, Docker, CI và bản triển khai.']]
end=table(c,roles,[68,104,355],34,537,'small')
section(c,'6','Kế hoạch dùng AI và thực hiện',end+15)
y=para(c,'<b>AI hỗ trợ lập trình (Mức 4 theo PHAN_CONG)</b> dùng Codex để đề xuất thiết kế, kiểm thử và rà soát. Mỗi người đọc lại phần mình, kiểm chứng bằng test và ghi AI_LOG gồm prompt, phần sử dụng, sửa sai, commit/PR.',34,end+42,527,'small')
y=para(c,'<b>AI trong sản phẩm</b> chấm tin cậy từ phiếu và độ mới, đối chiếu SHA-256 ảnh. Mô hình học máy/chatbot là hướng mở rộng; tách kết quả trên dữ liệu tổng hợp khỏi đánh giá thực địa. Mọi gợi ý cần được đối chiếu với dữ liệu báo cáo.',34,y+5,527,'small')
y=para(c,'<b>Lộ trình</b> M1 chốt thiết kế và board → M2 tài khoản, quyền và 2 CRUD deploy (26/11) → M3 CI, review, đóng băng tính năng (30/11). Mỗi story thành issue, gắn người làm và PR; board theo To do / In progress / Review / Done.',34,y+5,527,'small')
link(c,'Repo · github.com/minhan2005-noon/team_project',REPO,34,779)
assert y<775,y
c.save()

c=canvas.Canvas(str(OUT/'M2_Bao_cao_Ban_do_diem_ngap.pdf'),pagesize=(W,H));c.setTitle('M2 - Báo cáo triển khai Bản đồ điểm ngập');c.setAuthor('Nhóm team_project')
header(c,'M2 · Báo cáo triển khai','Hạn nộp 23:59 ngày 26/11/2026 | Đối chiếu mã nguồn và minh chứng thực tế',1,3)
section(c,'1','Sản phẩm và phạm vi bàn giao',108)
y=para(c,'Ứng dụng web giúp người dân ghi nhận điểm ngập bằng vị trí, mức nước ước lượng, ảnh và thời gian. Người dùng xem báo cáo cộng đồng trên bản đồ, xác minh đúng/sai và quản lý nội dung của mình. Hai CRUD chính là <b>FloodReport</b> và <b>ReportVerification</b>. Tìm đường, trợ lý chat và mua nhanh là các tính năng mở rộng.',34,137,527)
link(c,'Production · teamproject-sand.vercel.app',PROD,34,y+12)
link(c,'Repository · minhan2005-noon/team_project',REPO,34,y+29)
section(c,'2','Đăng nhập và kiểm soát quyền',y+62)
rows=[['<b>Ngữ cảnh quyền</b>','<b>Hành động được thực hiện</b>'],['Khách chưa đăng nhập','Truy cập màn hình tài khoản; API báo cáo yêu cầu đăng nhập và trả 401 nếu thiếu phiên.'],['Tác giả báo cáo','Tạo, đọc, sửa, xóa báo cáo của mình; không tự bỏ phiếu cho báo cáo mình.'],['Thành viên khác','Đọc báo cáo được phép xem; tạo, đọc, đổi hoặc rút phiếu của chính mình; không sửa/xóa báo cáo của người khác.']]
end=table(c,rows,[124,403],34,y+89)
para(c,'Better Auth 1.7 quản lý email/mật khẩu và cookie phiên. Prisma 7 nối PostgreSQL; mật khẩu lưu dạng hash. Luồng quên mật khẩu dùng email OTP. Next.js kiểm tra session và origin trước khi chuyển yêu cầu nội bộ tới backend; Zod kiểm tra dữ liệu vào.',34,end+12,527)
para(c,'<b>Điểm cần hoàn thiện theo rubric</b> — hiện quyền được xác định theo phiên và quan hệ sở hữu. Schema User chưa có trường role hay mô hình gán vai trò độc lập. Nhóm cần chốt với giảng viên cách đáp ứng tiêu chí “phân quyền vai trò” hoặc bổ sung vai trò nghiệp vụ rõ ràng.',34,end+66,527)
shot=ROOT/'tmp/pdfs/m2-login.png'
if shot.exists():
    img=ImageReader(str(shot));iw,ih=img.getSize();sh=180;sw=sh*iw/ih
    c.drawImage(img,34,H-574-sh,width=sw,height=sh,mask='auto')
    para(c,'Ảnh trang đăng nhập trên production, chụp khi soạn báo cáo ngày 26/11/2026.',34,761,527,'small')
c.showPage()
header(c,'M2 · Hai chức năng CRUD','Luồng nghiệp vụ, API và ràng buộc dữ liệu',2,3)
section(c,'3','CRUD 1 · Báo cáo điểm ngập',109)
rows=[['<b>Thao tác</b>','<b>API</b>','<b>Hành vi và điều kiện</b>'],['Tạo','POST /api/reports','Nhập vị trí, địa điểm, mức nước, ảnh/mô tả. Trả 201 và báo cáo.'],['Đọc','GET /api/reports<br/>GET /api/reports/:id','Danh sách phân trang, chi tiết, số phiếu và điểm tin cậy.'],['Sửa','PATCH /api/reports/:id','Chỉ tác giả cập nhật trường hợp lệ; thay/gỡ ảnh khi cần.'],['Xóa','DELETE /api/reports/:id','Chỉ tác giả xóa; ảnh và phiếu liên quan xóa theo quan hệ.']]
end=table(c,rows,[48,174,305],34,138,'small')
para(c,'<b>Dữ liệu hợp lệ</b> gồm latitude từ −90 đến 90, longitude từ −180 đến 180, mức nước nguyên 0–500 cm; địa điểm 1–300 ký tự, mô tả tối đa 2.000 ký tự. Ảnh JPEG/PNG/WebP tối đa 2 MiB. Hash SHA-256 hỗ trợ nhận diện hai ảnh giống từng byte.',34,end+12,527,'small')
section(c,'4','CRUD 2 · Xác minh báo cáo',end+66)
rows=[['<b>Thao tác</b>','<b>API</b>','<b>Hành vi và điều kiện</b>'],['Tạo','POST .../:id/verification','Phiếu DUNG hoặc SAI cho báo cáo của người khác.'],['Đọc','GET /api/reports/:id','Chi tiết trả confirmCount, disputeCount và myVerdict.'],['Sửa','PATCH .../:id/verification','Đổi ý kiến trong phiếu của người đang đăng nhập.'],['Xóa','DELETE .../:id/verification','Rút phiếu của mình và cập nhật tổng xác minh.']]
end=table(c,rows,[48,174,305],34,end+94,'small')
para(c,'Dấu “...” trong bảng là /api/reports. Khóa chính (reportId, userId) đảm bảo một phiếu/người/báo cáo. Tạo phiếu trùng trả 409; tự xác minh hoặc sửa/xóa báo cáo của người khác trả 403. Khóa hàng và giao dịch bảo vệ cập nhật đồng thời.',34,end+12,527,'small')
section(c,'5','Dữ liệu và kiến trúc vận hành',end+65)
y=end+94
for x,ww,title,tx in [(34,153,'Next.js + Better Auth','Giao diện, session, proxy'),(221,153,'Node.js API','Quyền, Zod, giao dịch'),(408,153,'Python AI','Điểm tin cậy, insights')]:
    rect(c,x,y,ww,52,PALE,LINE);text(c,title,x+9,y+9,9,'Bold');para(c,tx,x+9,y+28,ww-18,'small')
line(c,[(187,y+26),(221,y+26)],TEAL,1.2);line(c,[(374,y+26),(408,y+26)],TEAL,1.2)
y=para(c,'<b>PostgreSQL dùng chung</b> lưu User, Session, Account, Verification (OTP), FloodReport, ReportVerification và ReportPhoto. ReportVerification nối User với FloodReport theo quan hệ nhiều-nhiều; mỗi báo cáo có 0 hoặc 1 ảnh tải lên. Bình luận, audit và giữ hàng nằm ở bảng mở rộng.',34,y+65,527)
y=para(c,'<b>Triển khai</b> vercel.json khai báo frontend Next.js và hai dịch vụ container backend/AI với service bindings. Compose cung cấp môi trường local, migration và hộp thư Mailpit. Hai PR đã merge theo luồng nhánh tính năng → dev → main được liệt kê ở trang 3.',34,y+12,527)
assert y<785,y
c.showPage()
header(c,'M2 · Minh chứng & bàn giao','Kết quả kiểm tra ngày 26/11/2026 và các hạng mục cần chốt khi nộp',3,3)
section(c,'6','Kết quả kiểm chứng',108)
rows=[['<b>Nguồn minh chứng</b>','<b>Kết quả và phạm vi xác nhận</b>'],['Chạy lại khi soạn PDF','AI 14/14 test đạt. Backend 9 test đạt, 1 test tích hợp bỏ qua vì thiếu TEST_DATABASE_URL. TypeScript kiểm tra không phát hiện lỗi.'],['Production, kiểm tra chỉ đọc','/login trả HTTP 200. /api/reports khi không có phiên trả 401 và thông báo đăng nhập. /api/auth/get-session trả 200 với phiên rỗng.'],['Nhật ký dự án 08:51–12:17','Đã ghi nhận test Docker/QA về báo cáo, ảnh, xác minh, đổi mật khẩu và 5 nhóm smoke test. Browser QA desktop/mobile có tạo, sửa, xóa, tải lại và xác minh chéo.'],['Giới hạn minh chứng hiện tại','Lượt soạn PDF chưa chạy lại toàn bộ CRUD và email OTP trên production; cần đối chiếu bằng hai tài khoản demo và dữ liệu dùng để nộp.']]
end=table(c,rows,[130,397],34,137,'small')
section(c,'7','Danh sách PR đã merge',end+18)
y=link(c,'PR #1 · Chatbot v3 + AI scoring v3 + sửa trang giới thiệu',REPO+'/pull/1',34,end+46)
y=para(c,'feature/giao_dien_test_0.0.2 → dev · merge ngày 26/11/2026.',34,y+3,527,'small')
y=link(c,'PR #2 · Merge dev into main - M2: chatbot v3 + AI scoring v3',REPO+'/pull/2',34,y+10)
y=para(c,'dev → main · merge ngày 26/11/2026. Đây là danh sách PR nộp kèm, tách với các commit chưa qua PR.',34,y+3,527,'small')
section(c,'8','Checklist nộp và trách nhiệm',y+20)
rows=[['<b>Hạng mục</b>','<b>Người phụ trách</b>','<b>Trạng thái / đầu ra</b>'],['UI và luồng demo','Ân','Bản đồ, báo cáo, xác minh và giao diện tài khoản đã có.'],['Auth, API và quyền','Phát','Hai CRUD và quyền sở hữu đã có; cần chốt tiêu chí vai trò.'],['Dữ liệu và tài khoản mẫu','Quân','Schema/migration đã có; chuẩn bị hai tài khoản demo dùng để nộp.'],['AI và minh bạch sử dụng','Tuấn','Chấm điểm/ảnh trùng và chatbot đã có; hoàn thiện AI_LOG theo từng người.'],['Deploy, CI, board','Ngọc','Có production và PR; kiểm tra CRUD live, SMTP và đính kèm GitHub Project board.']]
end=table(c,rows,[119,95,313],34,y+47,'small')
para(c,'<b>Trước khi nộp</b> đăng ký/đăng nhập bằng hai tài khoản, thử đủ tạo-đọc-sửa-xóa báo cáo và phiếu trên production; lưu minh chứng quyền 401/403/409. Kiểm tra khôi phục mật khẩu bằng SMTP thật. URL board và tài khoản demo chưa được xác định trong nguồn tài liệu đã kiểm tra.',34,end+13,527,'small')
para(c,'<b>Cơ sở biên soạn</b> yêu cầu B.4 do người dùng cung cấp; PHAN_CONG.md; schema Prisma; backend/src; README các phần; NHAT_KY_TIEN_DO.md; GitHub PR #1–#2 và kiểm tra production. Bản báo cáo phản ánh mã local tại commit nền 0df6bd0 cùng các thay đổi đang làm, có thể khác bản đang deploy.',34,end+69,527,'tiny')
assert end+112<799,end
c.save()
for p in OUT.glob('M[12]*.pdf'):
    r=PdfReader(p);print(p.name,len(r.pages),'pages')
    for i,page in enumerate(r.pages): print(i+1,len(page.extract_text()))
