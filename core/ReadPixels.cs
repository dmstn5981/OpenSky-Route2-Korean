using System;
using System.Text;
using System.Threading.Tasks;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;
// Sole input: JPEG bytes from the isolated connector, encoded one line per frame.
// No network, files, desktop capture, logging or control access.
internal static class ReadPixels {
    private static async Task<string> Read(OcrEngine engine, byte[] input) {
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
            using (var pixels = await decoder.GetSoftwareBitmapAsync()) {
                var recognition = await engine.RecognizeAsync(pixels);
                var result = new StringBuilder();
                foreach (var line in recognition.Lines) {
                    if (result.Length > 4800) break;
                    result.AppendLine(line.Text);
                }
                return result.ToString();
            }
        }
    }
    [MTAThread]
    private static int Main() {
        try {
            var kr = new Windows.Globalization.Language("ko");
            var engine = OcrEngine.TryCreateFromLanguage(kr);
            if (engine == null) return 3;
            string data;
            while ((data=Console.ReadLine()) != null) {
                if (data.Length > 5500000) return 4;
                string value = "";
                try { value=Read(engine,Convert.FromBase64String(data)).GetAwaiter().GetResult(); }
                catch { value=""; }
                Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(value)));
            }
            return 0;
        } catch { return 1; }
    }
}
