Invento Print Helper
====================

Prints Invento receipts and barcode labels straight to any printer installed
in Windows (USB, network or Bluetooth) - no print window, and no "Windows is
using this printer's driver" problem.

Install (once per computer)
1. Unzip this folder somewhere permanent, e.g. Documents\Invento Print Helper.
2. Double-click "Install (start with Windows).bat".
   (If Windows asks, choose "Run anyway" / "More info -> Run anyway".)
3. In Invento, open a receipt or the labels page, click the printer menu next
   to "Print Receipt" / "Print directly" and pick your printer from the list
   (it shows "Print Helper - Windows printer").

Receipt printers: install the printer's normal Windows driver (or "Generic / Text Only").
Label printers: choose the printer language on the labels page
(TSPL for Xprinter, TSC, Gprinter...; ZPL for Zebra).

Using Invento on your own domain? Add it to "allowedOrigins" in config.json,
then run "Start Invento Print Helper.bat" again (or restart the computer).

Remove: double-click "Uninstall.bat".
Log file: %LOCALAPPDATA%\InventoPrintHelper\helper.log

-------------------------------------------------------------------------------
مساعد الطباعة من إنفنتو

يطبع الإيصالات وملصقات الباركود مباشرة على أي طابعة مثبتة في ويندوز، بدون نافذة
الطباعة، وبدون مشكلة "ويندوز يستخدم تعريف هذه الطابعة".

التثبيت (مرة واحدة لكل كمبيوتر):
1. فك ضغط هذا المجلد في مكان دائم، مثل المستندات.
2. اضغط مرتين على "Install (start with Windows).bat".
3. في إنفنتو، افتح قائمة الطابعة بجانب "طباعة الإيصال" أو "طباعة مباشرة" واختر طابعتك.

للإزالة: اضغط مرتين على "Uninstall.bat".
