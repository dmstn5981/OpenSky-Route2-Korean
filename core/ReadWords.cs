using System;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Globalization;
using System.Threading.Tasks;
using System.Collections.Generic;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

// Local, input-only view reader. For every JPEG on stdin it answers two lines:
//   S<base64>  a coarse brightness grid, ready before any text is recognised.
//              It says whether the picture changed, even when OCR finds nothing.
//   T<base64>  text anchors in normalized image units. Each line also
//              ends with the left edge and width of every word in it.
// The page is recognised in horizontal bands at the same time, because the cost
// of Windows OCR grows with the number of lines, not with the picture size.
// No capture, disk, pointer, network or user data log.
internal static class ReadWords {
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
    private const int CellsX=180,CellsY=101;
    // Mean brightness of each cell. Small enough to keep, too coarse to read.
    private static byte[] Grid(byte[] px,int width,int height) {
        var cells=new byte[2+CellsX*CellsY];
        cells[0]=(byte)CellsX;cells[1]=(byte)CellsY;
        for(int cy=0;cy<CellsY;cy++) {
            int y0=cy*height/CellsY,y1=Math.Max(y0+1,(cy+1)*height/CellsY);
            for(int cx=0;cx<CellsX;cx++) {
                int x0=cx*width/CellsX,x1=Math.Max(x0+1,(cx+1)*width/CellsX);
                long sum=0;int n=0;
                for(int y=y0;y<y1;y++) {
                    int at=(y*width+x0)*4;
                    for(int x=x0;x<x1;x++,at+=4) { sum+=px[at]*29+px[at+1]*150+px[at+2]*77; n++; }
                }
                cells[2+cy*CellsX+cx]=(byte)(sum/(n*256L));
            }
        }
        return cells;
    }
    private static async Task<string> Band(OcrEngine engine,byte[] px,int width,int height,int from,int to) {
        // The overlap keeps a line that crosses the border whole in one band.
        // Only the band that holds its centre reports it.
        // With only a few lines in a band Windows can take a straight page for a
        // tilted one. It then misreads letters and gives every place as it would
        // be on the straightened page, up to a whole row away. A screen is never
        // tilted, so another cut of the band is tried first.
        var result=new StringBuilder();
        OcrResult recognition=null;
        double tilt=0;int y0=0,y1=0;
        foreach(int pad in new[]{60,130,24}) {
            int a=Math.Max(0,from-pad),b=Math.Min(height,to+pad);
            using(var part=SoftwareBitmap.CreateCopyFromBuffer(px.AsBuffer(a*width*4,(b-a)*width*4),BitmapPixelFormat.Bgra8,width,b-a,BitmapAlphaMode.Ignore)) {
                var read=await engine.RecognizeAsync(part);
                double angle=read.TextAngle.HasValue?read.TextAngle.Value:0;
                if(recognition==null||Math.Abs(angle)<Math.Abs(tilt)) { recognition=read;tilt=angle;y0=a;y1=b; }
            }
            if(Math.Abs(tilt)<0.15)break;
        }
        {
            // What tilt is left is turned back around the middle of the band.
            double sin=Math.Sin(tilt*Math.PI/180),cos=Math.Cos(tilt*Math.PI/180),mx=width/2.0,my=(y1-y0)/2.0;
            Func<Windows.Foundation.Rect,Windows.Foundation.Rect> upright=r=>{
                if(tilt==0)return r;
                double x=r.X+r.Width/2-mx,y=r.Y+r.Height/2-my;
                return new Windows.Foundation.Rect(Math.Max(0,mx+x*cos-y*sin-r.Width/2),Math.Max(0,my+x*sin+y*cos-r.Height/2),r.Width,r.Height);
            };
            foreach(var line in recognition.Lines) {
                if(result.Length>10000)break;
                if(line.Words.Count==0||line.Text.Length>180)continue;
                double left=width,top=height,right=0,bottom=0;
                foreach(var word in line.Words) {
                    var box=upright(word.BoundingRect);
                    left=Math.Min(left,box.X);top=Math.Min(top,box.Y+y0);
                    right=Math.Max(right,box.X+box.Width);bottom=Math.Max(bottom,box.Y+box.Height+y0);
                }
                if(left>=right||top>=bottom)continue;
                var words=new StringBuilder();
                foreach(var word in line.Words) {
                    var box=upright(word.BoundingRect);
                    words.AppendFormat(CultureInfo.InvariantCulture,"{0}{1}:{2}:{3}",words.Length>0?",":"",
                        word.Text.Length,Math.Round(box.X*10000.0/width),Math.Round(box.Width*10000.0/width));
                }
                double middle=(top+bottom)/2;
                if(middle<from||middle>=to)continue;
                result.AppendFormat(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4} {5}\t{6}\n",
                    Math.Round((left+right)*500.0/width),Math.Round((top+bottom)*500.0/height),
                    Math.Round((right-left)*1000.0/width),Math.Round((bottom-top)*1000.0/height),
                    Framed(px,width,height,left,top,right,bottom)?1:0,
                    line.Text.Replace('\n',' ').Replace('\r',' ').Replace('\t',' '),words);
            }
        }
        return result.ToString();
    }
    private static async Task<byte[]> Pixels(byte[] input,int percent,int[] size) {
        using(var stream=new InMemoryRandomAccessStream()) {
            using(var w=new DataWriter(stream)) { w.WriteBytes(input); await w.StoreAsync(); w.DetachStream(); }
            stream.Seek(0);
            var decoder=await BitmapDecoder.CreateAsync(BitmapDecoder.JpegDecoderId,stream);
            if(decoder.PixelWidth>2800||decoder.PixelHeight>2800||decoder.PixelWidth<30||decoder.PixelHeight<30)return null;
            var max=Math.Min(2800u,OcrEngine.MaxImageDimension);
            var scale=Math.Min(percent/100.0,max/(double)Math.Max(decoder.PixelWidth,decoder.PixelHeight));
            var transform=new BitmapTransform();
            transform.ScaledWidth=(uint)Math.Round(decoder.PixelWidth*scale);
            transform.ScaledHeight=(uint)Math.Round(decoder.PixelHeight*scale);
            transform.InterpolationMode=BitmapInterpolationMode.Cubic;
            using(var pixels=await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore,transform,ExifOrientationMode.IgnoreExifOrientation,ColorManagementMode.DoNotColorManage)) {
                size[0]=pixels.PixelWidth;size[1]=pixels.PixelHeight;
                var px=new byte[checked(size[0]*size[1]*4)];
                pixels.CopyToBuffer(px.AsBuffer());
                return px;
            }
        }
    }
    private static void Answer(char kind,byte[] value) {
        Console.WriteLine(kind+Convert.ToBase64String(value));
        Console.Out.Flush();
    }
    [MTAThread]
    private static int Main(string[] args) {
        try {
            int percent=args.Length>0?Int32.Parse(args[0],CultureInfo.InvariantCulture):150;
            int bands=args.Length>1?Int32.Parse(args[1],CultureInfo.InvariantCulture):4;
            if(percent<100||percent>200||bands<1||bands>8)return 6;
            var kr=new Windows.Globalization.Language("ko");
            var engines=new OcrEngine[bands];
            for(int i=0;i<bands;i++) { engines[i]=OcrEngine.TryCreateFromLanguage(kr); if(engines[i]==null)return 3; }
            string data;
            while((data=Console.ReadLine())!=null) {
                if(data.Length>5500000)return 4;
                byte[] px=null;bool shown=false;string text="";
                try {
                    var size=new int[2];
                    px=Pixels(Convert.FromBase64String(data),percent,size).GetAwaiter().GetResult();
                    Answer('S',px==null?new byte[0]:Grid(px,size[0],size[1]));shown=true;
                    if(px!=null) {
                        var work=new Task<string>[bands];
                        for(int i=0;i<bands;i++) {
                            int n=i,from=size[1]*i/bands,to=size[1]*(i+1)/bands;
                            work[i]=Task.Run(()=>Band(engines[n],px,size[0],size[1],from,to));
                        }
                        text=String.Concat(Task.WhenAll(work).GetAwaiter().GetResult());
                    }
                } catch { text=""; }
                finally { if(px!=null)Array.Clear(px,0,px.Length); }
                if(!shown)Answer('S',new byte[0]);
                Answer('T',Encoding.UTF8.GetBytes(text));
            }
            return 0;
        } catch { return 1; }
    }
}
