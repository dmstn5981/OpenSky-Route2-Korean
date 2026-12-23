using System;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Globalization;
using System.Threading.Tasks;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

// Local, input-only OCR worker. Reads one JPEG on stdin, emits text anchors
// in normalized image units. No capture, disk, pointer, network or user data log.
internal static class ReadControls {
    // Detect aligned contrast on four sides of a word group. This only
    // qualifies hints. It never sets pointer coordinates or asserts a role.
    private static double Edge(byte[] px,int width,int height,bool horizontal,int line,int center,int half) {
        int dim=horizontal?height:width,span=horizontal?width:height;
        if(line<2||line>=dim-2||center<half||center+half>=span) return 0;
        int hit=0,count=0;
        for(int i=-half;i<=half;i+=Math.Max(1,half/11)) {
            int x=horizontal?center+i:line,y=horizontal?line:center+i;
            int at=(y*width+x)*4,step=horizontal?width*4:4;
            int peak=0;
            for(int j=0;j<3;j++) {
                int a=px[at-2*step+j],b=px[at+j],c=px[at+2*step+j];
                peak=Math.Max(peak,Math.Max(Math.Abs(a-b),Math.Max(Math.Abs(b-c),Math.Abs(a-c))));
            }
            if(peak>=17)hit++;
            count++;
        }
        return (double)hit/count;
    }
    // Small antialiased curves on rounded buttons may be up to a few pixels
    // off the initial centre scanline when checked over the full edge.
    private static double Band(byte[] p,int w,int h,bool horizontal,int at,int center,int half) {
        double best=0;
        for (int i=-3;i<=3;i++) best=Math.Max(best,Edge(p,w,h,horizontal,at+i,center,half));
        return best;
    }
    // Individual JPEG fringes are short. Look for a roughly symmetric
    // pair and then for support beyond the short scanline through the text.
    private static bool Pair(byte[] px,int w,int h,bool horizontal,int lo,int hi,int limit,int center,int half,int th,out int neg,out int pos) {
        int lower=Math.Max(3,(int)(th*(horizontal?0.18:0.26)));
        double best=-1;
        neg=pos=0;
        var left=new System.Collections.Generic.List<int>();
        var right=new System.Collections.Generic.List<int>();
        for(int i=lower;i<=limit;i++) {
            if(Edge(px,w,h,horizontal,lo-i,center,half)>=0.71)left.Add(i);
            if(Edge(px,w,h,horizontal,hi+i,center,half)>=0.71)right.Add(i);
        }
        foreach(int a in left)foreach(int b in right) {
            int d=Math.Abs(a-b);
            if(d>Math.Max(th*(horizontal?0.55:1.2),(a+b)*0.31))continue;
            double strength=(a+b)/(double)(th+a+b) - d/(double)(a+b+th);
            if(strength>best){neg=a;pos=b;best=strength;}
        }
        return best>0;
    }
    private static bool Framed(byte[] px,int width,int height,double x0,double y0,double x1,double y1) {
        int tw=(int)Math.Round(x1-x0),th=(int)Math.Round(y1-y0);
        if(tw<5||th<6||tw>width*0.245||th>height*0.085)return false;
        int cx=(int)Math.Round((x0+x1)/2),cy=(int)Math.Round((y0+y1)/2);
        int capY=Math.Min(Math.Max(16,th*2),Math.Max(24,height/18));
        int dx=Math.Max(7,tw*4/10),dy=Math.Max(3,th/4);
        int left,right,top,bottom;
        if(!Pair(px,width,height,true,(int)y0,(int)y1,capY,cx,dx,th,out top,out bottom))return false;
        int capX=Math.Min(width/8,Math.Max(48,th*8));
        if(!Pair(px,width,height,false,(int)x0,(int)x1,capX,cy,dy,th,out left,out right))return false;
        int bx=(int)x0-left,ex=(int)x1+right,by=(int)y0-top,ey=(int)y1+bottom;
        double h1=Band(px,width,height,true,by,(bx+ex)/2,Math.Max(5,(ex-bx)*32/100));
        double h2=Band(px,width,height,true,ey,(bx+ex)/2,Math.Max(5,(ex-bx)*32/100));
        double v1=Band(px,width,height,false,bx,(by+ey)/2,Math.Max(3,(ey-by)*17/100));
        double v2=Band(px,width,height,false,ex,(by+ey)/2,Math.Max(3,(ey-by)*17/100));
        if(Math.Min(h1,h2)<0.68||Math.Min(v1,v2)<0.65||h1+h2+v1+v2<3.05)return false;
        double ratio=(double)(tw+left+right)/(th+top+bottom);
        return ratio>0.7&&ratio<17;
    }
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
                byte[] px=new byte[checked(pixels.PixelHeight*pixels.PixelWidth*4)];
                pixels.CopyToBuffer(px.AsBuffer());
                try {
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
                    result.AppendFormat(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4} {5}\n",
                        Math.Round((left+right)*500.0/pixels.PixelWidth),
                        Math.Round((top+bottom)*500.0/pixels.PixelHeight),
                        Math.Round((right-left)*1000.0/pixels.PixelWidth),
                        Math.Round((bottom-top)*1000.0/pixels.PixelHeight),
                        Framed(px,pixels.PixelWidth,pixels.PixelHeight,left,top,right,bottom)?1:0,
                        line.Text.Replace('\n',' ').Replace('\r',' '));
                }
                return result.ToString();
                } finally { Array.Clear(px,0,px.Length); }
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
