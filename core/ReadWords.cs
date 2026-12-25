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
//   T<base64>  text anchors in normalized image units. Changed here: each line also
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
        Parallel.For(0,CellsY,cy=>{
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
        });
        return cells;
    }
    private static async Task<string> Band(OcrEngine engine,byte[] px,byte[] plain,int width,int height,int from,int to) {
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
            using(var part=SoftwareBitmap.CreateCopyFromBuffer(plain.AsBuffer(a*width*4,(b-a)*width*4),BitmapPixelFormat.Bgra8,width,b-a,BitmapAlphaMode.Ignore)) {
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
    // Light words on a coloured button are often left out by Windows, above all when nothing else stands in that row.
    // Every such patch is turned into dark words on white and read once more, all of them on one small sheet.
    private const int Cell=8,Most=48;
    private sealed class Patch { public int X,Y,W,H,Top; public byte Ground; }
    private static byte Light(byte[] px,int at) { return (byte)((px[at]*29+px[at+1]*150+px[at+2]*77)>>8); }
    private static List<Patch> Patches(byte[] px,int width,int height) {
        int nx=width/Cell,ny=height/Cell;
        var dark=new bool[nx*ny];
        Parallel.For(0,ny,cy=>{
            var seen=new byte[16];
            for(int cx=0;cx<nx;cx++) {
                // Sixteen samples of a cell. The ground is what most of them have, whatever letter crosses it.
                int n=0;
                for(int y=1;y<Cell;y+=2)for(int x=1;x<Cell;x+=2)seen[n++]=Light(px,((cy*Cell+y)*width+cx*Cell+x)*4);
                Array.Sort(seen);
                dark[cy*nx+cx]=seen[5]<168;
            }
        });
        var found=new List<Patch>();var mark=new bool[nx*ny];var stack=new Stack<int>();
        for(int s=0;s<dark.Length;s++) {
            if(!dark[s]||mark[s])continue;
            int x0=nx,y0=ny,x1=-1,y1=-1,count=0;stack.Push(s);mark[s]=true;
            while(stack.Count>0) {
                int c=stack.Pop(),x=c%nx,y=c/nx;count++;
                x0=Math.Min(x0,x);x1=Math.Max(x1,x);y0=Math.Min(y0,y);y1=Math.Max(y1,y);
                if(x>0&&dark[c-1]&&!mark[c-1]){mark[c-1]=true;stack.Push(c-1);}
                if(x<nx-1&&dark[c+1]&&!mark[c+1]){mark[c+1]=true;stack.Push(c+1);}
                if(y>0&&dark[c-nx]&&!mark[c-nx]){mark[c-nx]=true;stack.Push(c-nx);}
                if(y<ny-1&&dark[c+nx]&&!mark[c+nx]){mark[c+nx]=true;stack.Push(c+nx);}
            }
            int w=(x1-x0+1)*Cell,h=(y1-y0+1)*Cell;
            // A button or a bar, not a photo, a letter or a whole dark window.
            if(w<32||h<24||h>200||w<h*0.8||count<(x1-x0+1)*(y1-y0+1)*0.6)continue;
            var p=new Patch{X=Math.Max(0,x0*Cell-4),Y=Math.Max(0,y0*Cell-4)};
            p.W=Math.Min(width,x0*Cell+w+4)-p.X;p.H=Math.Min(height,y0*Cell+h+4)-p.Y;
            var histogram=new int[256];int all=0;
            for(int y=y0*Cell;y<y0*Cell+h;y+=2)for(int x=x0*Cell;x<x0*Cell+w;x+=2){histogram[Light(px,(y*width+x)*4)]++;all++;}
            int best=0,sum=0,most=-1;
            for(int g=0;g<256;g++){sum=0;for(int d=-3;d<=3;d++)if(g+d>=0&&g+d<256)sum+=histogram[g+d];if(sum>most){most=sum;best=g;}}
            int bright=0;for(int g=Math.Min(255,best+55);g<256;g++)bright+=histogram[g];
            // One even ground, and some of it is written on in a lighter tone.
            if(best>175||most<all*0.35||bright<all*0.012||bright>all*0.5)continue;
            p.Ground=(byte)best;found.Add(p);
            if(found.Count>=Most)break;
        }
        return found;
    }
    // The frame around a button and the lines of a table make Windows take what is inside for a drawing and leave it out.
    // Thin straight lines that are longer than any stroke of a letter are painted over with what lies beside them.
    private static byte[] Plain(byte[] px,int width,int height) {
        var light=new byte[width*height];
        Parallel.For(0,height,y=>{for(int x=0,at=y*width;x<width;x++,at++)light[at]=Light(px,at*4);});
        var to=(byte[])px.Clone();
        const int far=4,step=18;
        Parallel.For(far,height-far,y=>{
            int run=0;
            for(int x=0;x<=width;x++) {
                int at=y*width+x;
                bool line=x<width&&Math.Abs(light[at]-light[at-far*width])>=step&&Math.Abs(light[at]-light[at+far*width])>=step;
                if(line){run++;continue;}
                if(run>=90)for(int i=x-run;i<x;i++)for(int d=-2;d<=2;d++) {
                    int a=((y+d)*width+i)*4,b=((d<=0?y-far:y+far)*width+i)*4;
                    to[a]=px[b];to[a+1]=px[b+1];to[a+2]=px[b+2];
                }
                run=0;
            }
        });
        Parallel.For(far,width-far,x=>{
            int run=0;
            for(int y=0;y<=height;y++) {
                int at=y*width+x;
                bool line=y<height&&Math.Abs(light[at]-light[at-far])>=step&&Math.Abs(light[at]-light[at+far])>=step;
                if(line){run++;continue;}
                if(run>=48)for(int i=y-run;i<y;i++)for(int d=-2;d<=2;d++) {
                    int a=(i*width+x+d)*4,b=(i*width+(d<=0?x-far:x+far))*4;
                    to[a]=px[b];to[a+1]=px[b+1];to[a+2]=px[b+2];
                }
                run=0;
            }
        });
        return to;
    }
    // From one step to the next most of a screen stays as it is. Of the last pictures a number is kept for each part and the
    // words that were read there, never the picture. A part with the same number is not read again.
    private sealed class Kept<T> {
        private readonly Dictionary<ulong,KeyValuePair<int,T>> all=new Dictionary<ulong,KeyValuePair<int,T>>();private int turn;
        public void Next(){lock(all){turn++;var old=new List<ulong>();foreach(var k in all)if(turn-k.Value.Key>12)old.Add(k.Key);foreach(var k in old)all.Remove(k);}}
        public bool Get(ulong key,out T value){lock(all){KeyValuePair<int,T> one;bool have=all.TryGetValue(key,out one);value=one.Value;if(have)all[key]=new KeyValuePair<int,T>(turn,one.Value);return have;}}
        public void Set(ulong key,T value){lock(all)all[key]=new KeyValuePair<int,T>(turn,value);}
    }
    private static readonly Kept<string> parts=new Kept<string>();
    private static readonly Kept<string[]> alones=new Kept<string[]>();
    private const ulong Prime=1099511628211;
    private static unsafe ulong Number(byte* p,int bytes,ulong h) {
        ulong a=h^14695981039346656037,b=h+Prime,c=~h,d=h*Prime+7;int n=bytes/32;ulong* q=(ulong*)p;
        for(int i=0;i<n;i++,q+=4){a=(a^q[0])*Prime;b=(b^q[1])*Prime;c=(c^q[2])*Prime;d=(d^q[3])*Prime;}
        for(int i=n*32;i<bytes;i++)a=(a^p[i])*Prime;
        a=(a^(a>>29))*Prime;b=(b^(b>>31))*Prime;c=(c^(c>>27))*Prime;d=(d^(d>>33))*Prime;return ((a*Prime^b)*Prime^c)*Prime^d;
    }
    private static unsafe ulong[] Numbers(byte[] px,byte[] plain,int width,int height) {
        var rows=new ulong[height];
        Parallel.For(0,height,y=>{fixed(byte* a=px)fixed(byte* b=plain)rows[y]=Number(b+(long)y*width*4,width*4,Number(a+(long)y*width*4,width*4,(ulong)width));});
        return rows;
    }
    private static async Task<string> Part(OcrEngine engine,byte[] px,byte[] plain,ulong[] rows,int width,int height,int from,int to) {
        // The lines that are cut by the border are looked at a little further, and so is the frame around a button.
        ulong key=(ulong)from*31+(ulong)to;for(int y=Math.Max(0,from-140);y<Math.Min(height,to+140);y++)key=(key^rows[y])*Prime+(key>>31);
        string text;if(parts.Get(key,out text))return text;
        text=await Band(engine,px,plain,width,height,from,to);parts.Set(key,text);return text;
    }
    private static async Task<string> Buttons(OcrEngine engine,byte[] px,int width,int height) {
        var patches=Patches(px,width,height);
        if(patches.Count==0)return "";
        const int gap=28;
        int sw=0,sh=gap;
        foreach(var p in patches){p.Top=sh;sh+=p.H+gap;sw=Math.Max(sw,p.W+2*gap);}
        sw=Math.Max(sw,200);sh=Math.Max(sh,120);
        if(sh>OcrEngine.MaxImageDimension||sw>OcrEngine.MaxImageDimension)return "";
        var sheet=new byte[sw*sh*4];
        for(int i=0;i<sheet.Length;i++)sheet[i]=255;
        Parallel.ForEach(patches,p=>{
            double span=Math.Max(40,255-p.Ground);
            for(int y=0;y<p.H;y++)for(int x=0;x<p.W;x++) {
                int l=Light(px,((p.Y+y)*width+p.X+x)*4),v=(int)(255-Math.Max(0,Math.Min(1,(l-p.Ground)/span))*255);
                // Outside of the button the page is light as well. That is no letter.
                if(y<6||x<6||y>=p.H-6||x>=p.W-6)v=255;
                int at=((p.Top+y)*sw+gap+x)*4;
                sheet[at]=sheet[at+1]=sheet[at+2]=(byte)v;
            }
        });
        OcrResult read;
        using(var part=SoftwareBitmap.CreateCopyFromBuffer(sheet.AsBuffer(),BitmapPixelFormat.Bgra8,sw,sh,BitmapAlphaMode.Ignore))read=await engine.RecognizeAsync(part);
        if(read.TextAngle.HasValue&&Math.Abs(read.TextAngle.Value)>=0.15)return "";
        var result=new StringBuilder();
        foreach(var line in read.Lines) {
            if(line.Words.Count==0||line.Text.Length>180)continue;
            double left=sw,top=sh,right=0,bottom=0;
            foreach(var word in line.Words){var b=word.BoundingRect;left=Math.Min(left,b.X);top=Math.Min(top,b.Y);right=Math.Max(right,b.X+b.Width);bottom=Math.Max(bottom,b.Y+b.Height);}
            double middle=(top+bottom)/2;
            var p=patches.Find(q=>middle>=q.Top&&middle<q.Top+q.H);
            if(p==null||left>=right)continue;
            double dx=p.X-gap,dy=p.Y-p.Top;
            var words=new StringBuilder();
            foreach(var word in line.Words)words.AppendFormat(CultureInfo.InvariantCulture,"{0}{1}:{2}:{3}",words.Length>0?",":"",word.Text.Length,Math.Round((word.BoundingRect.X+dx)*10000.0/width),Math.Round(word.BoundingRect.Width*10000.0/width));
            result.AppendFormat(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4} {5}\t{6}\n",
                Math.Round((left+right+2*dx)*500.0/width),Math.Round((top+bottom+2*dy)*500.0/height),
                Math.Round((right-left)*1000.0/width),Math.Round((bottom-top)*1000.0/height),
                p.W<width*0.245&&p.H<height*0.085?1:0,line.Text.Replace('\n',' ').Replace('\r',' ').Replace('\t',' '),words);
        }
        return result.ToString();
    }
    // One to three letters alone in a row are often left out by Windows or read as strokes, because nothing beside them
    // says how tall and how wide a letter is. All such islands of the page are set close together on one sheet, dark on
    // white, so that they look like lines of text. Two sheets with another order and spacing and the page itself vote.
    private sealed class Island { public int X,Y,W,H,Row,Left; public byte Ground; public double Span; public string[][] Turns;public ulong Key;public string Text="",Words="";public string[] Read=new string[Passes]; }
    private static List<Island> Islands(byte[] px,int width,int height,List<Island> longer,List<int[]> boxes) {
        const int c=4;int nx=width/c,ny=height/c;
        var ink=new bool[nx*ny];var near=new bool[nx*ny];
        Parallel.For(0,ny,cy=>{
            for(int cx=0;cx<nx;cx++) {
                int lo=255,hi=0;
                for(int y=0;y<=c&&cy*c+y<height;y+=2)for(int x=0;x<=c&&cx*c+x<width;x+=2){int l=Light(px,((cy*c+y)*width+cx*c+x)*4);if(l<lo)lo=l;if(l>hi)hi=l;}
                ink[cy*nx+cx]=hi-lo>=34;
            }
            int last=-99;
            for(int cx=0;cx<nx;cx++)if(ink[cy*nx+cx]){if(cx-last<=GapX)for(int i=last+1;i<cx;i++)near[cy*nx+i]=true;near[cy*nx+cx]=true;last=cx;}
        });
        var found=new List<Island>();var mark=new bool[nx*ny];var stack=new Stack<int>();
        for(int s=0;s<near.Length;s++) {
            if(!ink[s]||mark[s])continue;
            int x0=nx,y0=ny,x1=-1,y1=-1;stack.Push(s);mark[s]=true;
            while(stack.Count>0) {
                int k=stack.Pop(),x=k%nx,y=k/nx;
                if(ink[k]){x0=Math.Min(x0,x);x1=Math.Max(x1,x);y0=Math.Min(y0,y);y1=Math.Max(y1,y);}
                for(int dy=-2;dy<=2;dy++)for(int dx=-1;dx<=1;dx++) {
                    int ax=x+dx,ay=y+dy;if(ax<0||ay<0||ax>=nx||ay>=ny)continue;
                    int a=ay*nx+ax;if(near[a]&&!mark[a]){mark[a]=true;stack.Push(a);}
                }
            }
            int w=(x1-x0+1)*c,h=(y1-y0+1)*c;
            if(h>=12&&w>=4)boxes.Add(new[]{x0*c,y0*c,w,h});
            bool wide=w>h*4.7;
            if(h<16||h>96||w<4||(wide&&(h>72||longer.Count>=240)))continue;
            var p=new Island{X=Math.Max(0,x0*c-3),Y=Math.Max(0,y0*c-3)};
            p.W=Math.Min(width,x0*c+w+4)-p.X;p.H=Math.Min(height,y0*c+h+4)-p.Y;
            var ground=new int[256];int all=0;
            for(int x=0;x<p.W;x++){ground[Light(px,(p.Y*width+p.X+x)*4)]++;ground[Light(px,((p.Y+p.H-1)*width+p.X+x)*4)]++;}
            for(int y=0;y<p.H;y++){ground[Light(px,((p.Y+y)*width+p.X)*4)]++;ground[Light(px,((p.Y+y)*width+p.X+p.W-1)*4)]++;}
            int best=0,most=-1;for(int g=0;g<256;g++)if(ground[g]>most){most=ground[g];best=g;}
            var away=new int[256];
            for(int y=0;y<p.H;y++)for(int x=0;x<p.W;x++){away[Math.Abs(Light(px,((p.Y+y)*width+p.X+x)*4)-best)]++;all++;}
            int sum=0,span=255;for(;span>0;span--){sum+=away[span];if(sum>=all*0.02)break;}
            int full=0;for(int g=Math.Max(1,span/2);g<256;g++)full+=away[g];
            if(span<40||full>all*0.62)continue;
            p.Ground=(byte)best;p.Span=span;(wide?longer:found).Add(p);
            if(found.Count>=160)break;
        }
        return found;
    }
    // Cells of four pixels: a wider gap than this begins another word group.
    private const int GapX=6,Passes=2;
    private static async Task Sheet(OcrEngine engine,byte[] px,int width,List<Island> all,int pass,int space) {
        var list=new List<Island>();foreach(var q in all)list.Add(new Island{X=q.X,Y=q.Y,W=q.W,H=q.H,Ground=q.Ground,Span=q.Span});
        if(list.Count==0)return;
        const int edge=30,wide=1500;int sh=edge,at=edge,row=0,sw=300;
        foreach(var p in list) {
            int need=p.W+p.H*space/100;
            if(at+need>wide){sh+=at>edge?row+22:0;at=edge;row=0;}
            p.Left=at;p.Row=sh;at+=need;row=Math.Max(row,p.H);sw=Math.Max(sw,at+edge);
        }
        sh+=row+edge;
        if(sw>OcrEngine.MaxImageDimension||sh>OcrEngine.MaxImageDimension)return;
        var sheet=new byte[sw*sh*4];for(int i=0;i<sheet.Length;i++)sheet[i]=255;
        foreach(var p in list)for(int y=0;y<p.H;y++)for(int x=0;x<p.W;x++) {
            int l=Light(px,((p.Y+y)*width+p.X+x)*4);
            byte v=(byte)(255-Math.Min(1,Math.Abs(l-p.Ground)/p.Span)*255);
            int a=((p.Row+y)*sw+p.Left+x)*4;sheet[a]=sheet[a+1]=sheet[a+2]=v;
        }
        OcrResult read;
        using(var part=SoftwareBitmap.CreateCopyFromBuffer(sheet.AsBuffer(),BitmapPixelFormat.Bgra8,sw,sh,BitmapAlphaMode.Ignore))read=await engine.RecognizeAsync(part);
        foreach(var line in read.Lines)foreach(var word in line.Words) {
            var b=word.BoundingRect;double x=b.X+b.Width/2,y=b.Y+b.Height/2;
            int k=list.FindIndex(q=>y>=q.Row-4&&y<q.Row+q.H+4&&x>=q.Left-4&&x<q.Left+q.W+q.H*space/100);
            if(k>=0)all[k].Read[pass]=all[k].Read[pass]==null?word.Text:all[k].Read[pass]+" "+word.Text;
        }
    }
    // A line of text beside something that stands a little higher or lower, such as the answer of a page beside the button
    // that was pressed. Windows takes both for one line then and cuts the letters. Such lines are read once more by themselves.
    private static List<Island> Uneven(List<Island> longer,List<int[]> boxes) {
        var list=new List<Island>();
        foreach(var p in longer) {
            int x=p.X+3,y=p.Y+3,w=p.W-7,h=p.H-7;double middle=y+h/2.0;
            if(boxes.Exists(q=>{
                if(q[3]>h*4||q[3]<h*0.4)return false;
                int gap=Math.Max(q[0]-(x+w),x-(q[0]+q[2]));
                if(gap<-4||gap>h*5)return false;
                if(Math.Min(y+h,q[1]+q[3])-Math.Max(y,q[1])<Math.Min(h,q[3])*0.3)return false;
                return Math.Abs(q[1]+q[3]/2.0-middle)>=Math.Max(3,h*0.1);
            }))list.Add(p);
            if(list.Count>=40)break;
        }
        return list;
    }
    private static async Task Rows(OcrEngine engine,byte[] px,int width,List<Island> list) {
        if(list.Count==0)return;
        // One line alone tells Windows nothing about how straight the page is, so there are always a few.
        const int edge=30,space=26;int sw=300,block=0,times=Math.Max(1,(5+list.Count)/list.Count);
        foreach(var p in list){p.Left=edge;p.Row=edge+block;block+=p.H+space;sw=Math.Max(sw,p.W+2*edge);}
        int sh=2*edge+block*times;
        if(sw>OcrEngine.MaxImageDimension||sh>OcrEngine.MaxImageDimension)return;
        var sheet=new byte[sw*sh*4];for(int i=0;i<sheet.Length;i++)sheet[i]=255;
        foreach(var p in list)for(int y=0;y<p.H;y++)for(int x=0;x<p.W;x++) {
            int l=Light(px,((p.Y+y)*width+p.X+x)*4);
            byte v=(byte)(255-Math.Min(1,Math.Abs(l-p.Ground)/p.Span)*255);
            for(int n=0;n<times;n++){int a=((p.Row+n*block+y)*sw+p.Left+x)*4;sheet[a]=sheet[a+1]=sheet[a+2]=v;}
        }
        OcrResult read;
        using(var part=SoftwareBitmap.CreateCopyFromBuffer(sheet.AsBuffer(),BitmapPixelFormat.Bgra8,sw,sh,BitmapAlphaMode.Ignore))read=await engine.RecognizeAsync(part);
        if(read.TextAngle.HasValue&&Math.Abs(read.TextAngle.Value)>=0.15)return;
        foreach(var line in read.Lines) {
            if(line.Words.Count==0)continue;
            double top=sh,bottom=0;foreach(var word in line.Words){var b=word.BoundingRect;top=Math.Min(top,b.Y);bottom=Math.Max(bottom,b.Y+b.Height);}
            double middle=(top+bottom)/2;int turn=Math.Max(0,Math.Min(times-1,(int)((middle-edge)/block)));middle-=turn*block;var p=list.Find(q=>middle>=q.Row-4&&middle<q.Row+q.H+4);
            if(p==null)continue;
            // Two lines in one place are no line of text.
            if(p.Turns==null)p.Turns=new string[times][];
            if(p.Turns[turn]!=null){p.Turns[turn]=new string[0];continue;}
            var words=new StringBuilder();
            foreach(var word in line.Words)words.AppendFormat(CultureInfo.InvariantCulture,"{0}{1}:{2}:{3}",words.Length>0?",":"",word.Text.Length,Math.Round((word.BoundingRect.X+p.X-edge)*10000.0/width),Math.Round(word.BoundingRect.Width*10000.0/width));
            p.Turns[turn]=new[]{line.Text.Replace('\n',' ').Replace('\r',' ').Replace('\t',' '),words.ToString()};
        }
        // The copies vote.
        foreach(var p in list) {
            int most=0;if(p.Turns==null)continue;
            foreach(var a in p.Turns)if(a!=null&&a.Length==2&&Letters(a[0])){int n=0;foreach(var b in p.Turns)if(b!=null&&b.Length==2&&b[0]==a[0])n++;if(n>most){most=n;p.Text=a[0];p.Words=a[1];}}
        }
    }
    // The lines that were read alone take the place of what the page gave there. A line that reached into them keeps the rest.
    private static string Mended(string page,List<Island> rows,byte[] px,int width,int height) {
        if(rows.Count==0)return page;
        var lines=new List<string>(page.Split('\n'));var add=new StringBuilder();
        foreach(var p in rows) {
            if(p.Words.Length==0||!Letters(p.Text))continue;
            int l=p.X+3,r1=p.X+p.W-4,u=p.Y+3,d=p.Y+p.H-4;
            double x0=l*10000.0/width,x1=r1*10000.0/width,y0=u*1000.0/height,y1=d*1000.0/height,mid=(y0+y1)/2;
            for(int i=lines.Count-1;i>=0;i--) {
                var f=lines[i].Split(new[]{' '},6);if(f.Length<6)continue;
                double y=Double.Parse(f[1],CultureInfo.InvariantCulture),h=Double.Parse(f[3],CultureInfo.InvariantCulture);
                if(Math.Abs(y-mid)>Math.Max(y1-y0,h)*0.75)continue;
                var tail=f[5].Split('\t');var text=tail[0].Split(' ');var at=tail.Length>1?tail[1].Split(','):new string[0];
                if(at.Length!=text.Length)continue;
                var keep=new List<int>();
                for(int k=0;k<at.Length;k++){var c=at[k].Split(':');double m=Double.Parse(c[1],CultureInfo.InvariantCulture)+Double.Parse(c[2],CultureInfo.InvariantCulture)/2;if(m<x0-10||m>x1+10)keep.Add(k);}
                if(keep.Count==at.Length)continue;
                lines.RemoveAt(i);
                if(keep.Count==0)continue;
                double a=1e9,b=0;var words=new List<string>();var said=new List<string>();
                foreach(int k in keep){var c=at[k].Split(':');double s=Double.Parse(c[1],CultureInfo.InvariantCulture),e=s+Double.Parse(c[2],CultureInfo.InvariantCulture);a=Math.Min(a,s);b=Math.Max(b,e);words.Add(at[k]);said.Add(text[k]);}
                lines.Insert(i,String.Format(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4} {5}\t{6}",Math.Round((a+b)/20),f[1],Math.Max(1,Math.Round((b-a)/10)),f[3],f[4],String.Join(" ",said),String.Join(",",words)));
            }
            add.AppendFormat(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4} {5}\t{6}\n",Math.Round((x0+x1)/20),Math.Round(mid),Math.Max(1,Math.Round((x1-x0)/10)),Math.Round(y1-y0),
                Framed(px,width,height,l,u,r1,d)?1:0,p.Text,p.Words);
        }
        return String.Join("\n",lines)+add;
    }
    private static async Task<List<Island>> Alone(OcrEngine[] engines,int first,byte[] plain,int width,int height,List<Island> rows) {
        var longer=new List<Island>();var boxes=new List<int[]>();
        var list=Islands(plain,width,height,longer,boxes);rows.AddRange(Uneven(longer,boxes));list.Sort((a,b)=>a.H-b.H);
        var fresh=new List<Island>();var known=new List<Island>();
        foreach(var p in list){string[] was;p.Key=Mark(plain,width,p);if(alones.Get(p.Key,out was)){p.Read=was;known.Add(p);}else fresh.Add(p);}
        // A few words alone on a sheet are no text for Windows, so some that were read before stand beside them.
        var beside=new List<Island>();if(fresh.Count>0&&fresh.Count<14)foreach(var q in known){if(beside.Count+fresh.Count>=14)break;beside.Add(new Island{X=q.X,Y=q.Y,W=q.W,H=q.H,Ground=q.Ground,Span=q.Span});}
        var all=new List<Island>(fresh);all.AddRange(beside);all.Sort((x,y)=>x.H!=y.H?x.H-y.H:x.Y!=y.Y?x.Y-y.Y:x.X-y.X);
        var back=new List<Island>(all);back.Reverse();
        var work=new List<Task>();int cuts=all.Count>70?2:1;
        for(int i=0;i<cuts;i++) {
            int n=i,from=all.Count*i/cuts,count=all.Count*(i+1)/cuts-from;
            if(count>0){work.Add(Task.Run(()=>Sheet(engines[first+n],plain,width,all.GetRange(from,count),0,30)));work.Add(Task.Run(()=>Sheet(engines[first+2+n],plain,width,back.GetRange(from,count),1,45)));}
        }
        work.Add(Task.Run(()=>Rows(engines[first+4],plain,width,rows)));
        await Task.WhenAll(work);
        foreach(var p in fresh)alones.Set(p.Key,p.Read);
        return list;
    }
    private static unsafe ulong Mark(byte[] px,int width,Island p) {
        ulong h=(ulong)p.W*4099+(ulong)p.H;fixed(byte* a=px)for(int y=0;y<p.H;y++)h=Number(a+((long)(p.Y+y)*width+p.X)*4,p.W*4,h);return h;
    }
    private static bool Letters(string s){foreach(char c in s)if(Char.IsDigit(c)||(c>='가'&&c<='힣')||(c>='A'&&c<='Z')||(c>='a'&&c<='z'))return true;return false;}
    private static string Settled(string page,List<Island> islands,byte[] px,int width,int height) {
        var lines=page.Split('\n');var add=new StringBuilder();var at4=new double[lines.Length][];
        for(int i=0;i<lines.Length;i++){var f=lines[i].Split(new[]{' '},6);if(f.Length==6)at4[i]=new[]{Double.Parse(f[0],CultureInfo.InvariantCulture),Double.Parse(f[1],CultureInfo.InvariantCulture),Double.Parse(f[2],CultureInfo.InvariantCulture)};}
        foreach(var p in islands) {
            int l=p.X+3,r1=p.X+p.W-4,u=p.Y+3,d=p.Y+p.H-4;
            double x0=l*1000.0/width,x1=r1*1000.0/width,y0=u*1000.0/height,y1=d*1000.0/height;
            bool whole=false;var inside=new List<int>();
            for(int i=0;i<lines.Length;i++) {
                var f=at4[i];if(f==null)continue;
                double x=f[0],y=f[1],w=f[2];
                if(y<y0-1||y>y1+1||x+w/2<x0||x-w/2>x1)continue;
                if(x>=x0-1&&x<=x1+1&&w<=(x1-x0)*1.25+2)inside.Add(i);else whole=true;
            }
            if(whole)continue;
            string own=inside.Count==1?lines[inside[0]].Split(new[]{' '},6)[5].Split('\t')[0]:null;
            // A longer word that the page gave in one piece stays as it is.
            if(own!=null&&own.Replace(" ","").Length>=4)continue;
            // What most of the readings say. The page's own word counts as one of them.
            var said=new List<string>();foreach(var r in p.Read)if(r!=null&&Letters(r))said.Add(r);if(own!=null&&Letters(own))said.Add(own);
            if(said.Count==0)continue;
            string best=said[0];int most=0;
            foreach(var a in said){int n=0;foreach(var b in said)if(b.Replace(" ","")==a.Replace(" ",""))n++;if(n>most){most=n;best=a;}}
            p.Text=best;
            foreach(int i in inside){lines[i]=null;at4[i]=null;}
            // Every word gets its share of the width, a gap counts as a third of a letter.
            var words=new StringBuilder();var cut=p.Text.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries);double units=-0.33,at=0;
            foreach(var w in cut)units+=w.Length+0.33;
            foreach(var w in cut) {
                words.AppendFormat(CultureInfo.InvariantCulture,"{0}{1}:{2}:{3}",words.Length>0?",":"",w.Length,Math.Round((x0+(x1-x0)*at/units)*10),Math.Round((x1-x0)*w.Length/units*10));
                at+=w.Length+0.33;
            }
            add.AppendFormat(CultureInfo.InvariantCulture,"{0} {1} {2} {3} {4} {5}\t{6}\n",Math.Round((x0+x1)/2),Math.Round((y0+y1)/2),Math.Max(1,Math.Round(x1-x0)),Math.Round(y1-y0),
                Framed(px,width,height,l,u,r1,d)?1:0,String.Join(" ",cut),words);
        }
        return String.Join("\n",Array.FindAll(lines,x=>x!=null))+add;
    }
    // What the page itself gave stays. A button only adds what is missing there.
    private static string Added(string page,string buttons) {
        if(buttons.Length==0)return page;
        var have=new List<double[]>();
        foreach(var line in page.Split('\n')) { var f=line.Split(' ');if(f.Length>5)have.Add(Array.ConvertAll(new[]{f[0],f[1],f[2],f[3]},s=>Double.Parse(s,CultureInfo.InvariantCulture))); }
        var result=new StringBuilder(page);
        foreach(var line in buttons.Split('\n')) {
            var f=line.Split(' ');if(f.Length<6)continue;
            double x=Double.Parse(f[0],CultureInfo.InvariantCulture),y=Double.Parse(f[1],CultureInfo.InvariantCulture),w=Double.Parse(f[2],CultureInfo.InvariantCulture),h=Double.Parse(f[3],CultureInfo.InvariantCulture);
            if(have.Exists(a=>Math.Abs(a[0]-x)<(a[2]+w)/2&&Math.Abs(a[1]-y)<(a[3]+h)/2))continue;
            result.Append(line).Append('\n');
        }
        return result.ToString();
    }
    private static async Task<BitmapDecoder> Open(byte[] input,InMemoryRandomAccessStream stream) {
        using(var w=new DataWriter(stream)) { w.WriteBytes(input); await w.StoreAsync(); w.DetachStream(); }
        stream.Seek(0);return await BitmapDecoder.CreateAsync(BitmapDecoder.JpegDecoderId,stream);
    }
    // Unpacked and enlarged in strips side by side. The pixels are the same as in one piece.
    private static async Task<byte[]> Pixels(byte[] input,int percent,int[] size) {
        uint w,h;
        using(var stream=new InMemoryRandomAccessStream()) {
            var decoder=await Open(input,stream);
            if(decoder.PixelWidth>4000||decoder.PixelHeight>4000||decoder.PixelWidth<30||decoder.PixelHeight<30)return null;
            var max=Math.Min(4480u,OcrEngine.MaxImageDimension);
            var scale=Math.Min(percent/100.0,max/(double)Math.Max(decoder.PixelWidth,decoder.PixelHeight));
            w=(uint)Math.Round(decoder.PixelWidth*scale);h=(uint)Math.Round(decoder.PixelHeight*scale);
            size[0]=(int)w;size[1]=(int)h;size[2]=(int)decoder.PixelWidth;
        }
        var px=new byte[checked((int)(w*h*4))];const int cuts=4;var work=new Task[cuts];
        for(int i=0;i<cuts;i++) {
            uint from=(uint)(h*i/cuts),to=(uint)(h*(i+1)/cuts);
            work[i]=Task.Run(async()=>{
                using(var stream=new InMemoryRandomAccessStream()) {
                    var decoder=await Open(input,stream);
                    var transform=new BitmapTransform{ScaledWidth=w,ScaledHeight=h,InterpolationMode=BitmapInterpolationMode.Cubic,Bounds=new BitmapBounds{X=0,Y=from,Width=w,Height=to-from}};
                    using(var pixels=await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore,transform,ExifOrientationMode.IgnoreExifOrientation,ColorManagementMode.DoNotColorManage))
                        pixels.CopyToBuffer(px.AsBuffer((int)(from*w*4),(int)((to-from)*w*4)));
                }
            });
        }
        await Task.WhenAll(work);return px;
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
            var engines=new OcrEngine[bands+6];
            for(int i=0;i<engines.Length;i++) { engines[i]=OcrEngine.TryCreateFromLanguage(kr); if(engines[i]==null)return 3; }
            Shapes.Ready();
            System.Threading.ThreadPool.QueueUserWorkItem(_=>Shapes.Warm());
            string data;
            while((data=Console.ReadLine())!=null) {
                if(data.Length>5500000)return 4;
                byte[] px=null;bool shown=false;string text="";
                try {
                    var size=new int[3];
                    px=Pixels(Convert.FromBase64String(data),percent,size).GetAwaiter().GetResult();
                    Answer('S',px==null?new byte[0]:Grid(px,size[0],size[1]));shown=true;
                    if(px!=null) {
                        var plain=Plain(px,size[0],size[1]);var marks=Numbers(px,plain,size[0],size[1]);parts.Next();alones.Next();
                        var work=new Task<string>[bands];
                        for(int i=0;i<bands;i++) {
                            int n=i,from=size[1]*i/bands,to=size[1]*(i+1)/bands;
                            work[i]=Task.Run(()=>Part(engines[n],px,plain,marks,size[0],size[1],from,to));
                        }
                        var buttons=Task.Run(()=>Buttons(engines[bands],px,size[0],size[1]));
                        var rows=new List<Island>();
                        var alone=Task.Run(()=>Alone(engines,bands+1,plain,size[0],size[1],rows));
                        text=Added(String.Concat(Task.WhenAll(work).GetAwaiter().GetResult()),buttons.GetAwaiter().GetResult());
                        var short3=alone.GetAwaiter().GetResult();
                        text=Settled(Mended(text,rows,px,size[0],size[1]),short3,px,size[0],size[1]);
                        text=Shapes.Checked(text,px,size[0],size[1],size[0]/(double)size[2]);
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
// Windows takes a Korean letter for another one that differs in one small stroke: "중" for "층", "신정" for "신청". What it
// read is drawn once more in the fonts of this computer and laid over the picture. Where a letter with one other part fits
// clearly better, it takes the place. A line that no font here fits is left as it was read.
internal static class Shapes {
    private const int N=22,Edge=3;
    private sealed class Glyph { public int L,T,R,B;public float[] Cell; }
    private sealed class Face {
        public System.Drawing.FontFamily Family;public System.Drawing.FontStyle Style;public string Name;public bool Smooth;public double Advance,Rise;public int Id;
    }
    // One face in one size, as it is drawn on a screen. Sizes go in quarters of a pixel.
    private sealed class Type {
        public Face F;public int Q;public double Top,High,Size,By=1;public int Used;
        public readonly System.Collections.Concurrent.ConcurrentDictionary<char,Glyph> Glyphs=new System.Collections.Concurrent.ConcurrentDictionary<char,Glyph>();
    }
    private sealed class Brush {
        public readonly Dictionary<int,System.Drawing.Bitmap> Maps=new Dictionary<int,System.Drawing.Bitmap>();
        public readonly Dictionary<int,System.Drawing.Graphics> Pens=new Dictionary<int,System.Drawing.Graphics>();
        public readonly Dictionary<int,System.Drawing.Font> Fonts=new Dictionary<int,System.Drawing.Font>();
        public readonly Dictionary<int,System.Drawing.Bitmap> Sheets=new Dictionary<int,System.Drawing.Bitmap>();
        public readonly Dictionary<int,System.Drawing.Graphics> Rakes=new Dictionary<int,System.Drawing.Graphics>();
    }
    [ThreadStatic] private static Brush brush;
    private static List<Face> faces;
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<int,Type> types=new System.Collections.Concurrent.ConcurrentDictionary<int,Type>();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<int,double> wide=new System.Collections.Concurrent.ConcurrentDictionary<int,double>();
    private static readonly System.Drawing.StringFormat Exact=Typographic();
    private static System.Drawing.StringFormat Typographic(){var f=new System.Drawing.StringFormat(System.Drawing.StringFormat.GenericTypographic);f.FormatFlags|=System.Drawing.StringFormatFlags.MeasureTrailingSpaces;return f;}
    private static bool Korean(char c){return c>='가'&&c<='힣';}
    private static Glyph Draw(Type t,char c) {
        return t.Glyphs.GetOrAdd(c,k=>{
            if(brush==null)brush=new Brush();
            int w=(int)Math.Ceiling(t.Size*1.35)+2*Edge,h=(int)Math.Ceiling(t.Size*1.5)+2*Edge,own=t.Q*2+(t.F.Smooth?1:0);
            System.Drawing.Bitmap map;System.Drawing.Graphics g;System.Drawing.Font font;
            if(!brush.Maps.TryGetValue(own,out map)) {
                map=new System.Drawing.Bitmap(w,h,System.Drawing.Imaging.PixelFormat.Format32bppRgb);g=System.Drawing.Graphics.FromImage(map);
                g.TextRenderingHint=t.F.Smooth?System.Drawing.Text.TextRenderingHint.AntiAlias:System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
                brush.Maps[own]=map;brush.Pens[own]=g;
            }
            g=brush.Pens[own];
            font=Pen(t);
            g.Clear(System.Drawing.Color.White);g.DrawString(k.ToString(),font,System.Drawing.Brushes.Black,(float)Edge,(float)Edge,Exact);g.Flush();
            var o=new Glyph{L=w,T=h,R=-1,B=-1};var ink=new float[w*h];
            var bits=map.LockBits(new System.Drawing.Rectangle(0,0,w,h),System.Drawing.Imaging.ImageLockMode.ReadOnly,System.Drawing.Imaging.PixelFormat.Format32bppRgb);
            var row=new byte[bits.Stride];
            for(int y=0;y<h;y++) {
                System.Runtime.InteropServices.Marshal.Copy(new IntPtr(bits.Scan0.ToInt64()+(long)y*bits.Stride),row,0,row.Length);
                for(int x=0;x<w;x++){float v=1-(row[x*4]*29+row[x*4+1]*150+row[x*4+2]*77)/65280f;ink[y*w+x]=v;if(v>=0.42f){o.L=Math.Min(o.L,x);o.R=Math.Max(o.R,x);o.T=Math.Min(o.T,y);o.B=Math.Max(o.B,y);}}
            }
            map.UnlockBits(bits);
            if(t.High>0)o.Cell=Look(ink,w,h,Edge,t.Top,t.F.Advance*t.Size,t.High)??Nothing;
            return o;
        });
    }
    private static System.Drawing.Font Pen(Type t) {
        System.Drawing.Font font;int id=t.Q*64+t.F.Id;
        if(!brush.Fonts.TryGetValue(id,out font))brush.Fonts[id]=font=new System.Drawing.Font(t.F.Family,(float)t.Size,t.F.Style,System.Drawing.GraphicsUnit.Pixel);
        return font;
    }
    [System.Runtime.InteropServices.DllImport("gdiplus.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode,ExactSpelling=true)]
    private static extern int GdipDrawDriverString(IntPtr graphics,string text,int length,IntPtr font,IntPtr brush,[System.Runtime.InteropServices.In] System.Drawing.PointF[] places,int flags,IntPtr matrix);
    private static IntPtr Native(object o,System.Type type,string name){return (IntPtr)type.GetField(name,System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic).GetValue(o);}
    private const int Across=16,Down=4;
    // Many letters of one type at once. The same pixels as one by one, without laying out each letter as a text of its own.
    private static void Fill(Type t,IEnumerable<char> wanted) {
        List<char> need=null;HashSet<char> seen=null;foreach(char c in wanted)if(Korean(c)&&!t.Glyphs.ContainsKey(c)){if(need==null){need=new List<char>();seen=new HashSet<char>();}if(seen.Add(c))need.Add(c);}
        if(need==null||need.Count<2)return;
        if(brush==null)brush=new Brush();
        int w=(int)Math.Ceiling(t.Size*1.35)+2*Edge,h=(int)Math.Ceiling(t.Size*1.5)+2*Edge,own=t.Q*2+(t.F.Smooth?1:0);
        System.Drawing.Bitmap map;System.Drawing.Graphics g;
        if(!brush.Sheets.TryGetValue(own,out map)) {
            map=new System.Drawing.Bitmap(w*Across,h*Down,System.Drawing.Imaging.PixelFormat.Format32bppRgb);g=System.Drawing.Graphics.FromImage(map);
            g.TextRenderingHint=t.F.Smooth?System.Drawing.Text.TextRenderingHint.AntiAlias:System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            brush.Sheets[own]=map;brush.Rakes[own]=g;
        }
        g=brush.Rakes[own];var font=Pen(t);
        for(int from=0;from<need.Count;from+=Across*Down) {
            int n=Math.Min(Across*Down,need.Count-from);var at=new System.Drawing.PointF[n];var text=new string(need.GetRange(from,n).ToArray());
            for(int i=0;i<n;i++)at[i]=new System.Drawing.PointF(i%Across*w+Edge,(float)(i/Across*h+Edge+t.Size*t.F.Rise));
            g.Clear(System.Drawing.Color.White);
            if(GdipDrawDriverString(Native(g,typeof(System.Drawing.Graphics),"nativeGraphics"),text,n,Native(font,typeof(System.Drawing.Font),"nativeFont"),Native(System.Drawing.Brushes.Black,typeof(System.Drawing.Brush),"nativeBrush"),at,1,IntPtr.Zero)!=0)return;
            g.Flush();int high=((n+Across-1)/Across)*h;
            var bits=map.LockBits(new System.Drawing.Rectangle(0,0,w*Across,high),System.Drawing.Imaging.ImageLockMode.ReadOnly,System.Drawing.Imaging.PixelFormat.Format32bppRgb);
            var all=new byte[bits.Stride*high];System.Runtime.InteropServices.Marshal.Copy(bits.Scan0,all,0,all.Length);int stride=bits.Stride;map.UnlockBits(bits);
            for(int i=0;i<n;i++) {
                var o=new Glyph{L=w,T=h,R=-1,B=-1};var ink=new float[w*h];int left=i%Across*w*4,top=i/Across*h;
                for(int y=0;y<h;y++)for(int x=0,k=(top+y)*stride+left;x<w;x++,k+=4) {
                    float v=1-(all[k]*29+all[k+1]*150+all[k+2]*77)/65280f;ink[y*w+x]=v;if(v>=0.42f){o.L=Math.Min(o.L,x);o.R=Math.Max(o.R,x);o.T=Math.Min(o.T,y);o.B=Math.Max(o.B,y);}
                }
                if(t.High>0)o.Cell=Look(ink,w,h,Edge,t.Top,t.F.Advance*t.Size,t.High)??Nothing;
                t.Glyphs.TryAdd(text[i],o);
            }
        }
    }
    // Do letters drawn many at once look the same as one by one? For the test only.
    public static string Same() {
        Ready();var said=new StringBuilder();var some=new List<char>();var luck=new Random(7);for(int i=0;i<150;i++)some.Add((char)(0xAC00+luck.Next(11172)));foreach(char c in "가를확쨌품홀처음오신분께층간소리신청다음페이지")some.Add(c);
        foreach(var f in faces) {
            int all=0,differ=0,seat=0;var bad=new SortedDictionary<int,int>();double least=1;
            for(int q=36;q<=130;q+=1) {
                var a=Of(f,q);var b=new Type{F=f,Q=q,Size=q/4.0,Top=a.Top,High=a.High};Fill(b,some);
                foreach(char c in some){var one=Draw(a,c);Glyph many;if(!b.Glyphs.TryGetValue(c,out many)){differ++;continue;}all++;double s=Fit(one.Cell,many.Cell);least=Math.Min(least,s);if(s<0.99999){differ++;bad[q]=1;}if(one.L!=many.L||one.T!=many.T||one.R!=many.R||one.B!=many.B)seat++;}
            }
            said.Append(f.Name+": "+all+" letters, not the same "+differ+", other edges "+seat+", least fit "+least.ToString("0.0000",CultureInfo.InvariantCulture)+" sizes "+String.Join(",",bad.Keys)+"\n");
        }
        return said.ToString();
    }
    private static double Width(Face f,char c) {
        if(Korean(c))return f.Advance;
        return wide.GetOrAdd(f.Id*65536+c,k=>{
            using(var map=new System.Drawing.Bitmap(8,8))using(var g=System.Drawing.Graphics.FromImage(map))using(var font=new System.Drawing.Font(f.Family,200,f.Style,System.Drawing.GraphicsUnit.Pixel))
                return (g.MeasureString("가"+c+"가",font,System.Drawing.PointF.Empty,Exact).Width-g.MeasureString("가가",font,System.Drawing.PointF.Empty,Exact).Width)/200.0;
        });
    }
    private static Type Of(Face f,int q) {
        return types.GetOrAdd(q*64+f.Id,k=>{
            var t=new Type{F=f,Q=q,Size=q/4.0};double top=1e9,bottom=0;
            Fill(t,"가를확쨌품홀");foreach(char c in "가를확쨌품홀"){var g=Draw(t,c);top=Math.Min(top,g.T);bottom=Math.Max(bottom,g.B+1);}
            t.Top=top-1;t.High=bottom-top+2;t.Glyphs.Clear();return t;
        });
    }
    public static void Ready() {
        var list=new List<Face>();
        foreach(var spec in (Environment.GetEnvironmentVariable("SHAPES")??"Malgun Gothic,Malgun Gothic*,Malgun Gothic~,Malgun Gothic*~,Noto Sans KR~,Noto Sans KR*~,NanumGothic~,NanumGothic*~,Gulim,Batang").Split(',')) {
            try {
                bool bold=spec.Contains("*");var family=new System.Drawing.FontFamily(spec.TrimEnd('~','*'));
                var f=new Face{Family=family,Name=spec,Smooth=spec.EndsWith("~"),Style=bold?System.Drawing.FontStyle.Bold:System.Drawing.FontStyle.Regular,Id=list.Count};
                if(!family.IsStyleAvailable(f.Style))continue;
                f.Rise=family.GetCellAscent(f.Style)/(double)family.GetEmHeight(f.Style);
                using(var map=new System.Drawing.Bitmap(8,8))using(var g=System.Drawing.Graphics.FromImage(map))using(var font=new System.Drawing.Font(family,200,f.Style,System.Drawing.GraphicsUnit.Pixel))
                    f.Advance=(g.MeasureString("가나다",font,System.Drawing.PointF.Empty,Exact).Width-g.MeasureString("가",font,System.Drawing.PointF.Empty,Exact).Width)/400.0;
                list.Add(f);
            } catch { }
        }
        faces=list;
    }
    // The first picture would wait for all letters to be drawn. A page of everyday words in the usual sizes is looked at
    // before it comes. Nothing of what it says about types is kept, only the letters.
    public static void Warm() {
        try {
            const int W=1500,H=1100;var said=("주문 예약 확인 취소 다음 페이지 이전 화면으로 검색 바로가기 로그인 회원 가입 장바구니 배송 결제 오전 오후 시간 날짜 이름 전화 번호 주소 저장 삭제 수정 보내기 받기 열기 닫기 설정 도움말 문의 "+
                "공지 사항 자주 묻는 질문 이용 안내 신청 선택 완료 목록 보기 전체 새로 만들기 파일 편집 오늘 내일 요일 가격 무료 한 개 두 명 원입니다 있습니다 없습니다 했습니다 됩니다 주세요 하세요 찾는 많이 본 글 처음 오신 분께 여는 닫는 날").Split(' ');
            var page=new StringBuilder();var px=new byte[W*H*4];
            using(var map=new System.Drawing.Bitmap(W,H,System.Drawing.Imaging.PixelFormat.Format32bppRgb))using(var g=System.Drawing.Graphics.FromImage(map)) {
                g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;g.Clear(System.Drawing.Color.White);
                double y=6;int k=0;
                foreach(var style in new[]{System.Drawing.FontStyle.Regular,System.Drawing.FontStyle.Bold})foreach(float size in new[]{15f,16.25f,17.5f,18.75f,20f,25f})using(var font=new System.Drawing.Font("Malgun Gothic",size,style,System.Drawing.GraphicsUnit.Pixel))
                    for(int row=0;row<(size>20?1:style==System.Drawing.FontStyle.Bold?2:4)&&y+size*1.6<H;row++) {
                        double x=8;var text=new List<string>();var spans=new List<string>();
                        for(;;k++) {
                            var w=said[k%said.Length];double wide=g.MeasureString(w,font,System.Drawing.PointF.Empty,Exact).Width;if(x+wide>W-8)break;
                            g.DrawString(w,font,System.Drawing.Brushes.Black,(float)x,(float)y,Exact);text.Add(w);
                            spans.Add(w.Length+":"+(int)(x*10000/W)+":"+(int)(wide*10000/W));x+=wide+size*0.4;
                        }
                        page.Append("0 "+((y+size*0.68)*1000/H).ToString("0.0",CultureInfo.InvariantCulture)+" 1000 "+(size*1000/H).ToString("0.0",CultureInfo.InvariantCulture)+" 0 "+String.Join(" ",text)+"\t"+String.Join(",",spans)+"\n");
                        y+=size*1.6;
                    }
                g.Flush();
                var bits=map.LockBits(new System.Drawing.Rectangle(0,0,W,H),System.Drawing.Imaging.ImageLockMode.ReadOnly,System.Drawing.Imaging.PixelFormat.Format32bppRgb);
                System.Runtime.InteropServices.Marshal.Copy(bits.Scan0,px,0,px.Length);map.UnlockBits(bits);
            }
            Checked(page.ToString().TrimEnd('\n'),px,W,H,1);
            foreach(var t in types.Values){t.Used=0;t.By=1;}settled.Clear();
        } catch { }
    }
    private static bool Even(float[] v) {
        double mean=0;foreach(var a in v)mean+=a;mean/=v.Length;double all=0;for(int i=0;i<v.Length;i++){v[i]-=(float)mean;all+=v[i]*(double)v[i];}
        if(all<1e-9)return false;float by=(float)(1/Math.Sqrt(all));for(int i=0;i<v.Length;i++)v[i]*=by;return true;
    }
    private static unsafe double Fit(float[] a,float[] b) {
        float s=0,t=0,u=0,v=0;fixed(float* p=a)fixed(float* q=b)for(int i=0;i<N*N;i+=4){s+=p[i]*q[i];t+=p[i+1]*q[i+1];u+=p[i+2]*q[i+2];v+=p[i+3]*q[i+3];}
        return s+t+u+v;
    }
    // N by N samples of a region. Coordinates are the edges of pixels.
    private static unsafe float[] Look(float[] ink,int pw,int ph,double x0,double y0,double w,double h) {
        var to=new float[N*N];int many=Math.Max(1,(int)Math.Round(h/N/1.4));
        // Where the samples of a row fall is the same for all rows.
        int all=N*many;int* us=stackalloc int[all];float* fs=stackalloc float[all];
        for(int k=0;k<all;k++){double x=x0+(k/many+(k%many+0.5)/many)/N*w-0.5;int u=(int)Math.Floor(x);us[k]=u<0||u+1>=pw?-1:u;fs[k]=(float)(x-u);}
        fixed(float* from=ink)for(int k=0;k<all;k++) {
            double y=y0+(k/many+(k%many+0.5)/many)/N*h-0.5;int v=(int)Math.Floor(y);if(v<0||v+1>=ph)continue;
            float fy=(float)(y-v);float* r=from+v*pw;int row=k/many*N;
            for(int m=0;m<all;m++) {
                int u=us[m];if(u<0)continue;float fx=fs[m];
                to[row+m/many]+=(r[u]*(1-fx)+r[u+1]*fx)*(1-fy)+(r[u+pw]*(1-fx)+r[u+pw+1]*fx)*fy;
            }
        }
        return Even(to)?to:null;
    }
    private static readonly float[] Nothing=new float[N*N];
    private static float[] Cell(Type t,char c){return Draw(t,c).Cell;}
    // The dark and light of one word on an even ground.
    private sealed class Patch { public int X,Y,W,H;public float[] Ink; }
    private static Patch Cut(byte[] px,int width,int height,int x0,int y0,int x1,int y1) {
        var p=new Patch{X=Math.Max(0,x0),Y=Math.Max(0,y0)};p.W=Math.Min(width,x1)-p.X;p.H=Math.Min(height,y1)-p.Y;
        if(p.W<8||p.H<8||p.W>2400||p.H>200)return null;
        var light=new byte[p.W*p.H];var count=new int[256];
        for(int y=0;y<p.H;y++)for(int x=0;x<p.W;x++){int at=((p.Y+y)*width+p.X+x)*4;byte l=(byte)((px[at]*29+px[at+1]*150+px[at+2]*77)>>8);light[y*p.W+x]=l;count[l]++;}
        int best=0,most=-1;for(int g=0;g<256;g++){int s=0;for(int d=-2;d<=2;d++)if(g+d>=0&&g+d<256)s+=count[g+d];if(s>most){most=s;best=g;}}
        if(most<light.Length*0.3)return null;
        int sum=0,span=255;var away=new int[256];foreach(var l in light)away[Math.Abs(l-best)]++;
        for(;span>0;span--){sum+=away[span];if(sum>=light.Length*0.02)break;}
        if(span<40)return null;
        // Letters are either darker or lighter than what they stand on.
        int dark=0,bright=0;for(int g=0;g<256;g++){if(best-g>span/2)dark+=count[g];if(g-best>span/2)bright+=count[g];}
        p.Ink=new float[light.Length];for(int i=0;i<light.Length;i++){int d=dark>=bright?best-light[i]:light[i]-best;p.Ink[i]=Math.Max(0,Math.Min(1f,d/(float)span));}
        Bare(p);return p;
    }
    // The line under a link runs below the whole word. It is no part of a letter.
    private static void Bare(Patch p) {
        for(int y=p.H/2;y<p.H;y++) {
            int run=0,most=0;for(int x=0;x<p.W;x++){run=p.Ink[y*p.W+x]>=0.25f?run+1:0;most=Math.Max(most,run);}
            if(most>=p.W-9&&most>=p.H)for(int x=0;x<p.W;x++)p.Ink[y*p.W+x]=0;
        }
    }
    private sealed class Word { public string Text;public Patch P;public int T,B,L,R; }
    // Where the ink of the word begins and ends inside of its box.
    private static bool Ink(Word w) {
        var p=w.P;w.T=p.H;w.B=-1;w.L=p.W;w.R=-1;
        for(int y=0;y<p.H;y++)for(int x=0;x<p.W;x++)if(p.Ink[y*p.W+x]>=0.42f){w.T=Math.Min(w.T,y);w.B=Math.Max(w.B,y);w.L=Math.Min(w.L,x);w.R=Math.Max(w.R,x);}
        return w.R>w.L&&w.B>w.T;
    }
    // Letters that Windows gives when it saw none it knew: Chinese signs, strokes, arrows.
    private static bool Odd(char c){return c>='\u2E80'&&c<='\u9FFF'||c>='\u3100'&&c<='\u318F'||c>='\uF900'&&c<='\uFAFF';}
    // Where the letters of a word stand on the screen: the first one, how far the steps are stretched, and the height.
    private struct Place { public double X,By,Top,Fits; }
    private static double[] Steps(Type t,string s){var x=new double[s.Length];double at=0;for(int i=0;i<s.Length;i++){x[i]=at;at+=(Odd(s[i])?t.F.Advance:Width(t.F,s[i]))*t.Size;}return x;}
    private static double Mean(Type t,Word w,double[] steps,Place p,double screen) {
        double all=0;int n=0;Fill(t,w.Text);for(int i=0;i<steps.Length;i++)if(Korean(w.Text[i])){var o=Seen(w,t,p.X+p.By*steps[i],p.Top,screen);if(o!=null)all+=Fit(o,Cell(t,w.Text[i]));n++;}
        return n==0?0:all/n;
    }
    // The ink of the word says where it begins and ends. A letter that was read wrongly shifts one of the edges, so the word is
    // also laid from the other edge and with the step the type had elsewhere, and what fits best is taken.
    private static Place Lay(Type t,Word w,double screen,double[] steps,double lineTop,double lineBy,bool fast=false) {
        var s=w.Text;int high=int.MaxValue,low=0,k=s.Length-1;var best=new Place();
        Fill(t,s);foreach(char c in s)if(!Odd(c)){var g=Draw(t,c);if(g.R<0)return best;high=Math.Min(high,g.T);low=Math.Max(low,g.B+1);}
        if(low==0)return best;
        double first=(Odd(s[0])?t.Size*0.06:Draw(t,s[0]).L-Edge),last=(Odd(s[k])?t.Size*0.86:Draw(t,s[k]).R+1-Edge),l=w.L/screen,r=(w.R+1)/screen;
        var tops=new List<double>{(w.T+w.B+1)/2.0/screen-(high+low)/2.0};if(!Double.IsNaN(lineTop))tops.Add(lineTop-w.P.Y/screen);
        var ways=new List<double[]>();
        if(k==0)ways.Add(new[]{(l+r)/2-(first+last)/2,1});
        else {
            double by=(r-l-last+first)/steps[k];if(by>0.86&&by<1.2)ways.Add(new[]{l-first,by});
            double usual=Double.IsNaN(lineBy)?t.By:lineBy;if(Math.Abs(usual-by)*steps[k]>0.4&&Math.Abs(usual-by)*steps[k]<t.Size*0.6){ways.Add(new[]{l-first,usual});ways.Add(new[]{r-last-usual*steps[k],usual});}
        }
        for(int turn=0;turn<2;turn++) {
            foreach(var way in ways)foreach(double top in tops) {
                var p=new Place{X=way[0],By=way[1],Top=top};p.Fits=Mean(t,w,steps,p,screen);if(p.Fits>best.Fits)best=p;
            }
            if(best.Fits>=0.9||fast)break;
            // One of the letters may be taller or lower than the one that was read.
            if(turn==0){tops.Clear();tops.Add(w.T/screen-high);tops.Add((w.B+1)/screen-low);}
        }
        if(best.Fits<=0||best.Fits>=0.985||fast)return best;
        // Up to a pixel aside.
        for(double step=0.6;step>0.25;step/=2)for(int go=0;go<4;go++) {
            var p=best;if(go<2)p.X+=go==0?step:-step;else p.Top+=go==2?step:-step;p.Fits=Mean(t,w,steps,p,screen);if(p.Fits>best.Fits)best=p;
        }
        return best;
    }
    private static float[] Seen(Word w,Type t,double x,double top,double screen){return Look(w.P.Ink,w.P.W,w.P.H,x*screen,(top+t.Top)*screen,t.F.Advance*t.Size*screen,t.High*screen);}
    private static readonly double[][] Aside={new[]{0.0,0},new[]{-0.5,0},new[]{0.5,0},new[]{0,-0.5},new[]{0,0.5},new[]{-0.5,-0.5},new[]{0.5,-0.5},new[]{-0.5,0.5},new[]{0.5,0.5}};
    private static IEnumerable<char> Others(char c) {
        int k=c-0xAC00,a=k/588,b=k%588/28,e=k%28;
        for(int i=0;i<19;i++)if(i!=a)yield return (char)(0xAC00+(i*21+b)*28+e);
        for(int i=0;i<21;i++)if(i!=b)yield return (char)(0xAC00+(a*21+i)*28+e);
        for(int i=0;i<28;i++)if(i!=e)yield return (char)(0xAC00+(a*21+b)*28+i);
    }
    private static readonly List<char> Usual=Usually();
    private static List<char> Usually(){var l=new List<char>();for(int a=0;a<19*21;a++)foreach(int e in new[]{0,4,8,21})l.Add((char)(0xAC00+a*28+e));return l;}
    private static IEnumerable<char> Ends(int k){for(int e=0;e<28;e++)yield return (char)(0xAC00+k*28+e);}
    private const double Least=0.80,Floor=0.90,Share=0.45;
    // A letter that fits this well is right. "중" alone fits 0.968 where "층" stands.
    private const double Stop=0.98;
    private static readonly bool Tell=Environment.GetEnvironmentVariable("TELL")!=null;
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string,Seat> settled=new System.Collections.Concurrent.ConcurrentDictionary<string,Seat>();
    // One line: its type, how well each of its letters fits, and the letters that fit better.
    private struct Swap { public int Word,At;public char To; }
    private sealed class Seat {
        public string Line,Spans,Key;public string[] Head,Text;public Type T;
        // Only until the line is settled: its words, the longest two, the tallest of them, and how well the type fits so far.
        public Word[] Words;public List<Word> Some;public Word Tall;public double High,Most;public int[] Near;public bool Sought,Done;
        public readonly List<double> Fits=new List<double>();public readonly List<Swap> Swaps=new List<Swap>(); }
    private static string F3(double v){return v.ToString("0.000",CultureInfo.InvariantCulture);}
    private static Seat Line(string line,byte[] px,int width,int height,double screen) {
        var f=line.Split(new[]{' '},6);if(f.Length<6)return null;
        var tail=f[5].Split('\t');if(tail.Length<2)return null;
        var text=tail[0].Split(' ');var at=tail[1].Split(',');if(text.Length!=at.Length)return null;
        double y=Double.Parse(f[1],CultureInfo.InvariantCulture)*height/1000,h=Double.Parse(f[3],CultureInfo.InvariantCulture)*height/1000;
        var words=new Word[text.Length];var order=new List<Word>();
        for(int i=0;i<text.Length;i++) {
            int n=0,odd=0;foreach(char c in text[i])if(Korean(c))n++;else if(Odd(c))odd++;
            if(n==0||n+odd<text[i].Length*0.5||odd>n)continue;
            var s=at[i].Split(':');double l=Double.Parse(s[1],CultureInfo.InvariantCulture)*width/10000,w=Double.Parse(s[2],CultureInfo.InvariantCulture)*width/10000;
            var one=new Word{Text=text[i]};
            one.P=Cut(px,width,height,(int)(l-3),(int)(y-h/2-4),(int)(l+w+4),(int)(y+h/2+5));
            if(one.P!=null&&Ink(one)){words[i]=one;order.Add(one);}
        }
        if(order.Count==0)return null;
        // The same pixels were looked at before.
        ulong sign=14695981039346656037;foreach(var w in order)foreach(var v in w.P.Ink)sign=(sign^(ulong)(v*255))*1099511628211;
        string key=line+"\n"+sign;Seat old;if(!Tell&&settled.TryGetValue(key,out old))return old;
        order.Sort((a,b)=>b.Text.Length-a.Text.Length);
        var to=new Seat{Line=line,Head=f,Spans=tail[1],Text=text,Key=key,Words=words,Near=new int[faces.Count],Some=order.GetRange(0,Math.Min(2,order.Count))};
        to.Tall=to.Some[0];foreach(var w in to.Some)if(w.B-w.T>to.Tall.B-to.Tall.T)to.Tall=w;
        to.High=(to.Tall.B+1-to.Tall.T)/screen;return to;
    }
    private static double Whole(Type t,Seat s,double screen) {
        double best=0;foreach(var w in s.Some){double v=Lay(t,w,screen,Steps(t,w.Text),Double.NaN,Double.NaN).Fits;if(w.Text.Length<2)v*=0.97;best=Math.Max(best,v);}
        return best;
    }
    // Good enough to tell one type from another.
    private static double Quick(Type t,Seat s,double screen){var w=s.Some[0];return Lay(t,w,screen,Steps(t,w.Text),Double.NaN,Double.NaN,true).Fits;}
    // The size that the height of the letters asks for in this face, in quarters of a pixel. Letters on a screen are rounded
    // to whole pixels, so it may be a few quarters more or less.
    private static int Sized(Face g,Seat s) {
        int q=s.Near[g.Id];if(q!=0)return q;
        var big=Of(g,400);int up=int.MaxValue,down=0;
        foreach(char c in s.Tall.Text){if(Odd(c))continue;var d=Draw(big,c);if(d.R<0)continue;up=Math.Min(up,d.T);down=Math.Max(down,d.B+1);}
        q=down<=up?-1:(int)Math.Round(s.High*400/(down-up));if(q<32||q>480)q=-1;
        return s.Near[g.Id]=q;
    }
    private static int Better(KeyValuePair<double,Type> a,KeyValuePair<double,Type> b){int d=b.Key.CompareTo(a.Key);return d!=0?d:a.Value.Q!=b.Value.Q?a.Value.Q-b.Value.Q:a.Value.F.Id-b.Value.F.Id;}
    // Of the types that were found before, the one that fits the line best.
    private static void Known(Seat s,double screen,List<Type> some) {
        var near=new List<KeyValuePair<double,Type>>();
        foreach(var t in some){int q=Sized(t.F,s);if(q>0&&Math.Abs(t.Q-q)<=5)near.Add(new KeyValuePair<double,Type>(Quick(t,s,screen),t));}
        near.Sort(Better);
        for(int i=0;i<near.Count&&i<3&&near[i].Key>=near[0].Key-0.04&&s.Most<0.985;i++) {
            double v=Whole(near[i].Value,s,screen);if(v>s.Most){s.Most=v;s.T=near[i].Value;}
        }
    }
    // All faces in the size that the height allows, then the best of them in the sizes beside it.
    private static void Seek(Seat s,double screen) {
        s.Sought=true;var tried=new HashSet<Type>();var all=new List<KeyValuePair<double,Type>>();
        Action<Face,int> quick=(g,q)=>{if(q<32||q>480)return;var t=Of(g,q);if(tried.Add(t))all.Add(new KeyValuePair<double,Type>(Quick(t,s,screen),t));};
        foreach(var g in faces)quick(g,Sized(g,s));
        all.Sort(Better);if(all.Count==0||all[0].Key<0.45)return;
        var first=all.GetRange(0,Math.Min(4,all.Count));
        foreach(var one in first)if(one.Key>=first[0].Key-0.15)foreach(int d in new[]{-2,2,-4,4})quick(one.Value.F,one.Value.Q+d);
        all.Sort(Better);Type type=null;double most=0;
        for(int i=0;i<all.Count&&i<4&&all[i].Key>=all[0].Key-0.05;i++){double v=Whole(all[i].Value,s,screen);if(v>most){most=v;type=all[i].Value;}}
        for(int turn=0;turn<2&&type!=null&&most<0.99;turn++) {
            var was=type;foreach(int d in new[]{-1,1}){int q=was.Q+d;if(q<32||q>480)continue;var t=Of(was.F,q);double v=Whole(t,s,screen);if(v>most+0.0004){most=v;type=t;}}
            if(type==was)break;
        }
        if(most>s.Most){s.Most=most;s.T=type;}
    }
    // A page is written in a few types only. One line of each size, the one with the longest word, is held against every face
    // there is, and what it finds is tried on the others. That is as good as a search for each line, and many times faster.
    private static void Types(List<Seat> open,double screen,ParallelOptions wide) {
        var known=new List<Type>();foreach(var t in types.Values)if(t.Used>0)known.Add(t);
        if(known.Count>0)Parallel.ForEach(open,wide,s=>{try{Known(s,screen,known);}catch{}});
        for(int round=0;round<4;round++) {
            var left=new List<Seat>();foreach(var s in open)if(!s.Sought&&s.Most<(round==0?0.98:0.955))left.Add(s);
            if(left.Count==0)break;
            left.Sort((a,b)=>b.Some[0].Text.Length!=a.Some[0].Text.Length?b.Some[0].Text.Length-a.Some[0].Text.Length:String.CompareOrdinal(a.Line,b.Line));
            var some=new List<Seat>();foreach(var s in left)if(some.Count<16&&!some.Exists(r=>Math.Abs(Sized(faces[0],r)-Sized(faces[0],s))<=2))some.Add(s);
            Parallel.ForEach(some,wide,s=>{try{Seek(s,screen);}catch{}});
            var fresh=new List<Type>();foreach(var s in some)if(s.T!=null&&s.Most>=0.9&&!fresh.Contains(s.T))fresh.Add(s.T);
            if(fresh.Count>0)Parallel.ForEach(left,wide,s=>{try{if(!s.Sought)Known(s,screen,fresh);}catch{}});
        }
    }
    private static void Mend(Seat seat,double screen) {
        double most=seat.Most;var type=seat.T;var words=seat.Words;seat.T=null;
        if(Tell)Console.Error.WriteLine("line\t"+String.Join(" ",seat.Text)+"\t"+(type==null?"-":type.F.Name+" "+type.Size.ToString(CultureInfo.InvariantCulture))+"\t"+F3(most));
        if(type==null||most<Least)return;
        seat.T=type;
        // Words that fit well tell the others where the line stands and how wide its steps are.
        var laid=new Place[words.Length];var steps=new double[words.Length][];var tops=new List<double>();var bys=new List<double>();
        for(int i=0;i<words.Length;i++)if(words[i]!=null) {
            steps[i]=Steps(type,words[i].Text);laid[i]=Lay(type,words[i],screen,steps[i],Double.NaN,Double.NaN);
            if(laid[i].Fits>=0.93){tops.Add(laid[i].Top+words[i].P.Y/screen);if(words[i].Text.Length>2)bys.Add(laid[i].By);}
        }
        tops.Sort();bys.Sort();
        if(bys.Count>0){type.By=bys[bys.Count/2];System.Threading.Interlocked.Increment(ref type.Used);}else if(most>=0.93)System.Threading.Interlocked.Increment(ref type.Used);
        for(int i=0;i<words.Length;i++) {
            var w=words[i];if(w==null)continue;
            if(laid[i].Fits<0.93&&tops.Count>0){var p=Lay(type,w,screen,steps[i],tops[tops.Count/2],bys.Count>0?bys[bys.Count/2]:Double.NaN);if(p.Fits>laid[i].Fits)laid[i]=p;}
            if(laid[i].Fits<Least-0.2&&(tops.Count==0||w.Text.Length>1))continue;
            var now=w.Text.ToCharArray();
            for(int k=0;k<now.Length;k++) {
                bool odd=Odd(now[k]);if(!odd&&!Korean(now[k]))continue;
                char c=now[k];var cell=odd?null:Cell(type,c);double x=laid[i].X+laid[i].By*steps[i][k],own=0;int at=0;
                var looks=new float[Aside.Length][];
                for(int j=0;j<Aside.Length;j++){looks[j]=Seen(w,type,x+Aside[j][0],laid[i].Top+Aside[j][1],screen);if(looks[j]==null){looks[j]=Nothing;continue;}if(!odd){double s=Fit(looks[j],cell);if(s>own){own=s;at=j;}}}
                if(odd){double s;char g=Search(type,looks,out s);if(Tell)Console.Error.WriteLine("letter\t"+w.Text+"\t"+k+"\t"+c+"\t"+g+"\t0\t"+F3(s)+"\t"+type.F.Name+" "+type.Size.ToString(CultureInfo.InvariantCulture));if(s>=Floor)seat.Swaps.Add(new Swap{Word=i,At=k,To=g});continue;}
                if(own<0.88&&(k==0||k==now.Length-1)) {
                    // The first or the last letter of a word, and it does not fit at all: each other one is laid by its own edge.
                    double most1=own;char other=c;double top=tops.Count>0?tops[tops.Count/2]-w.P.Y/screen:laid[i].Top,l=w.L/screen,r=(w.R+1)/screen;
                    Fill(type,Others(c));foreach(char q in Others(c)) {
                        var g=Draw(type,q);if(g.R<0)continue;
                        double x1=now.Length==1?(l+r)/2-(g.L+g.R+1)/2.0+Edge:k==0?l-(g.L-Edge):r-(g.R+1-Edge);
                        if(Math.Abs(x1-x)>type.Size*0.3)continue;
                        for(int j=0;j<5;j++){var o=Seen(w,type,x1+Aside[j][0],top+Aside[j][1],screen);if(o==null)continue;double s=Fit(o,g.Cell);if(s>most1){most1=s;other=q;}}
                    }
                    if(Tell&&other!=c)Console.Error.WriteLine("letter\t"+w.Text+"\t"+k+"\t"+c+"\t"+other+"\t"+F3(own)+"\t"+F3(most1)+"\t"+type.F.Name+" "+type.Size.ToString(CultureInfo.InvariantCulture)+" edge");
                    if(other!=c&&most1>=Floor&&most1-own>=(1-own)*Share){seat.Swaps.Add(new Swap{Word=i,At=k,To=other});seat.Fits.Add(most1);continue;}
                }
                if(own<0.75) {
                    // Nothing of it fits: any letter, not only the ones that differ in one part.
                    double s;char g=Search(type,looks,out s);if(Tell)Console.Error.WriteLine("letter\t"+w.Text+"\t"+k+"\t"+c+"\t"+g+"\t"+F3(own)+"\t"+F3(s)+"\t"+type.F.Name+" "+type.Size.ToString(CultureInfo.InvariantCulture)+" any");
                    if(s>=0.94){seat.Swaps.Add(new Swap{Word=i,At=k,To=g});seat.Fits.Add(s);continue;}
                }
                if(own<Stop) {
                    // One part may be another one, or two of them: "중" is "층" with two small strokes less, and "증" lies between.
                    double first,second=0;char one=Nearest(type,looks,at,c,own,out first),two=one;if(one!=c)two=Nearest(type,looks,at,one,first,out second);
                    if(Tell)Console.Error.WriteLine("letter\t"+w.Text+"\t"+k+"\t"+c+"\t"+one+(two!=one?" "+two:"")+"\t"+F3(own)+"\t"+F3(first)+(two!=one?" "+F3(second):"")+"\t"+type.F.Name+" "+type.Size.ToString(CultureInfo.InvariantCulture));
                    double was=own;
                    if(one!=c&&Clearly(was,first)){c=one;own=first;if(two!=one&&Clearly(first,second)){c=two;own=second;}}
                    else if(two!=one&&two!=c&&Clearly(was,second)){c=two;own=second;}
                }
                // How well the letter fits after all: in the right face every letter does, the repaired ones too.
                seat.Fits.Add(own);
                if(c!=now[k])seat.Swaps.Add(new Swap{Word=i,At=k,To=c});
            }
        }
    }
    private static bool Clearly(double from,double to){return to>=Floor&&to-from>=(1-from)*Share&&to-from>=0.012;}
    // The letter that fits best of those that differ in one part.
    private static char Nearest(Type t,float[][] looks,int at,char c,double own,out double score) {
        char better=c;score=own;Fill(t,Others(c));
        var few=new List<KeyValuePair<double,char>>();foreach(char q in Others(c))few.Add(new KeyValuePair<double,char>(Fit(looks[at],Cell(t,q)),q));
        few.Sort((a,b)=>a.Key!=b.Key?b.Key.CompareTo(a.Key):a.Value-b.Value);
        for(int i=0;i<6&&i<few.Count;i++){var o=Cell(t,few[i].Value);foreach(var l in looks){double s=Fit(l,o);if(s>score){score=s;better=few[i].Value;}}}
        return better;
    }
    // A letter nothing is known about: first and middle part with the most usual endings, then every ending.
    private static char Search(Type t,float[][] looks,out double score) {
        var few=new List<KeyValuePair<double,int>>();
        Fill(t,Usual);
        for(int a=0;a<19;a++)for(int b=0;b<21;b++)foreach(int e in new[]{0,4,8,21}) {
            var o=Cell(t,(char)(0xAC00+(a*21+b)*28+e));double s=Fit(looks[0],o);few.Add(new KeyValuePair<double,int>(s,a*21+b));
        }
        few.Sort((p,q)=>q.Key.CompareTo(p.Key));score=0;char best='?';var done=new HashSet<int>();
        foreach(var one in few) {
            if(!done.Add(one.Value))continue;if(done.Count>8)break;
            Fill(t,Ends(one.Value));for(int e=0;e<28;e++){char c=(char)(0xAC00+one.Value*28+e);var o=Cell(t,c);foreach(var l in looks){double s=Fit(l,o);if(s>score){score=s;best=c;}}}
        }
        for(int turn=0;turn<2;turn++){char from=best;Fill(t,Others(from));foreach(char q in Others(from)){var o=Cell(t,q);foreach(var l in looks){double s=Fit(l,o);if(s>score){score=s;best=q;}}}if(best==from)break;}
        return best;
    }
    private static double Low(List<double> v,double part){if(v.Count==0)return 0;v.Sort();return v[(int)((v.Count-1)*part)];}
    public static string Checked(string page,byte[] px,int width,int height,double screen) {
        if(Tell)Console.OutputEncoding=new UTF8Encoding(false);
        if(faces==null||faces.Count==0)return page;
        var lines=page.Split('\n');var seats=new Seat[lines.Length];
        var wide=new ParallelOptions{MaxDegreeOfParallelism=8};
        Parallel.For(0,lines.Length,wide,i=>{try{seats[i]=Line(lines[i],px,width,height,screen);}catch(Exception e){if(Tell)Console.Error.WriteLine("error\t"+e.Message);}});
        var open=new List<Seat>();foreach(var s in seats)if(s!=null&&!s.Done)open.Add(s);
        Types(open,screen,wide);
        if(settled.Count>6000)settled.Clear();
        Parallel.ForEach(open,wide,s=>{try{Mend(s,screen);}catch(Exception e){s.T=null;s.Swaps.Clear();if(Tell)Console.Error.WriteLine("error\t"+e.Message);}s.Words=null;s.Some=null;s.Tall=null;s.Near=null;s.Done=true;settled[s.Key]=s;});
        // A face that is not on this computer is matched by its nearest neighbour, whose letters all fit a little less. Letters
        // are only changed where the others of the line, and all that is written in this type, show that it is the very one.
        var sure=new Dictionary<Type,bool>();
        foreach(var one in seats)if(one!=null&&one.Swaps.Count>0&&!sure.ContainsKey(one.T)) {
            var v=new List<double>();foreach(var s in seats)if(s!=null&&s.T!=null&&s.T.F==one.T.F&&Math.Abs(s.T.Size-one.T.Size)<=0.8)v.AddRange(s.Fits);
            sure[one.T]=v.Count>=5?Low(v,0.25)>=0.925&&Low(v,0.5)>=0.94:v.Count>=3&&Low(v,0)>=0.94;
            if(Tell)Console.Error.WriteLine("type\t"+one.T.F.Name+" "+one.T.Size.ToString(CultureInfo.InvariantCulture)+"\t"+v.Count+"\t"+F3(Low(v,0.25))+"\t"+F3(Low(v,0.5)));
        }
        for(int i=0;i<lines.Length;i++) {
            var s=seats[i];if(s==null||s.Swaps.Count==0||!sure[s.T])continue;
            if(Low(new List<double>(s.Fits),0.5)<0.94)continue;
            var text=(string[])s.Text.Clone();foreach(var c in s.Swaps){var w=text[c.Word].ToCharArray();w[c.At]=c.To;text[c.Word]=new string(w);}
            if(Tell)Console.Error.WriteLine("changed\t"+String.Join(" ",s.Text)+"\t"+String.Join(" ",text)+"\t"+s.T.F.Name+" "+s.T.Size.ToString(CultureInfo.InvariantCulture));
            lines[i]=String.Join(" ",s.Head,0,5)+" "+String.Join(" ",text)+"\t"+s.Spans;
        }
        return String.Join("\n",lines);
    }
}
