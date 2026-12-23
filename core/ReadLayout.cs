using System;
using System.Text;
using System.Globalization;
using System.Threading.Tasks;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

// Local, input-only OCR worker. Reads one JPEG on stdin, emits text anchors
// in normalized image units. No capture, disk, pointer, network or user data log.
internal static class ReadLayout {
    private static async Task<string> Read(OcrEngine engine, byte[] input,int percent) {
        using (var stream = new InMemoryRandomAccessStream()) {
            using (var w = new DataWriter(stream)) {
                w.WriteBytes(input);
                await w.StoreAsync();
                w.DetachStream();
            }
            stream.Seek(0);
            var decoder = await BitmapDecoder.CreateAsync(BitmapDecoder.JpegDecoderId,stream);
            if (decoder.PixelWidth > 1920 || decoder.PixelHeight > 1920 ||
                decoder.PixelWidth < 30 || decoder.PixelHeight < 30) return "";
            var max = Math.Min(2800u,OcrEngine.MaxImageDimension);
            var scale = Math.Min(percent/100.0,max/(double)Math.Max(decoder.PixelWidth,decoder.PixelHeight));
            var transform = new BitmapTransform();
            transform.ScaledWidth = (uint)Math.Round(decoder.PixelWidth*scale);
            transform.ScaledHeight = (uint)Math.Round(decoder.PixelHeight*scale);
            transform.InterpolationMode = BitmapInterpolationMode.Cubic;
            using (var pixels = await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore,transform,ExifOrientationMode.IgnoreExifOrientation,ColorManagementMode.DoNotColorManage)) {
                var recognition = await engine.RecognizeAsync(pixels);
                var result = new StringBuilder();
                foreach (var line in recognition.Lines) {
                    if (result.Length > 10000) break;
                    if (line.Words.Count == 0 || line.Text.Length > 180) continue;
                    double left=pixels.PixelWidth,top=pixels.PixelHeight,right=0,bottom=0;
                    foreach(var word in line.Words) {
                        var box = word.BoundingRect;
                        left=Math.Min(left,box.X);
                        top=Math.Min(top,box.Y);
                        right=Math.Max(right,box.X+box.Width);
                        bottom=Math.Max(bottom,box.Y+box.Height);
                    }
                    if (left>=right || top>=bottom) continue;
                    result.AppendFormat(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4}\n",
                        Math.Round((left+right)*500.0/pixels.PixelWidth),
                        Math.Round((top+bottom)*500.0/pixels.PixelHeight),
                        Math.Round((right-left)*1000.0/pixels.PixelWidth),
                        Math.Round((bottom-top)*1000.0/pixels.PixelHeight),
                        line.Text.Replace('\n',' ').Replace('\r',' '));
                }
                return result.ToString();
            }
        }
    }
    [MTAThread]
    private static int Main(string[] args) {
        try {
            int percent=args.Length>0?Int32.Parse(args[0],CultureInfo.InvariantCulture):150;
            if (percent<100||percent>200) return 6;
            var kr = new Windows.Globalization.Language("ko");
            var engine = OcrEngine.TryCreateFromLanguage(kr);
            if (engine == null) return 3;
            string data;
            while ((data=Console.ReadLine()) != null) {
                if (data.Length > 5500000) return 4;
                string value = "";
                try { value=Read(engine,Convert.FromBase64String(data),percent).GetAwaiter().GetResult(); }
                catch { value=""; }
                Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(value)));
            }
            return 0;
        } catch { return 1; }
    }
}
