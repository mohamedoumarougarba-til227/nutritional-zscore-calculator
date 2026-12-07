package main
import (
 "bytes"
 "fmt"
 "html/template"
 "os"
 "path/filepath"
 "regexp"
 "strings"
)
func check(ok bool, message string){if !ok{panic(message)}}
func main(){
 root:="docs/maintenance/auth-email-templates"
 files,err:=filepath.Glob(filepath.Join(root,"*.html"));check(err==nil&&len(files)==13,"exact thirteen source templates required")
 subjectBytes,err:=os.ReadFile(filepath.Join(root,"SUJETS.txt"));check(err==nil,"subjects missing")
 subjects:=map[string]string{}
 for _,block:=range strings.Split(strings.TrimSpace(strings.ReplaceAll(string(subjectBytes),"\r\n","\n")),"\n\n"){
  lines:=strings.Split(block,"\n");check(len(lines)==3,"unexpected subject record");subjects[lines[2]]=lines[1]
 }
 check(len(subjects)==13,"subject map must cover thirteen templates")
 count:=0
 for _,file:=range files{
  name:=filepath.Base(file);source,err:=os.ReadFile(file);check(err==nil,"source read")
  t,err:=template.New(name).Option("missingkey=error").Parse(string(source));check(err==nil,"template parse "+name)
  check(strings.Contains(subjects[name],"Z-Score Niger"),"exact subject missing "+name)
  for _,lang:=range []string{"fr","en","ar"}{
   d:=map[string]any{"Data":map[string]any{"language":lang},"Token":"01234567","Email":"new@example.invalid","NewEmail":"new@example.invalid","OldEmail":"old@example.invalid","Provider":"synthetic-provider","FactorType":"totp","ConfirmationURL":"https://example.invalid/local-fixture","SiteURL":"https://example.invalid","RedirectTo":"https://example.invalid"}
   var b bytes.Buffer;err=t.Execute(&b,d);check(err==nil,"template execution "+name+" "+lang)
   out:=b.String();check(strings.Contains(out,"lang=\""+lang+"\""),"locale "+name+" "+lang)
   dir:="ltr";if lang=="ar"{dir="rtl"};check(strings.Contains(out,"dir=\""+dir+"\""),"direction "+name)
   check(!strings.Contains(out,"{{")&&!strings.Contains(out,"<no value>"),"unresolved placeholder "+name)
   check(!regexp.MustCompile("(?i)<img\\b").MatchString(out),"external image "+name)
   check(!strings.Contains(out,"sendibt")&&!strings.Contains(out,"sender-sib"),"transport tracking in source "+name)
   for _,field:=range []string{"Token","Email","NewEmail","OldEmail","Provider","FactorType"}{if strings.Contains(string(source),"{{ ."+field+" }}"){check(strings.Contains(out,fmt.Sprint(d[field])),"missing substitution "+field+" in "+name)}}
   if strings.HasPrefix(name,"11-")||strings.HasPrefix(name,"12-")||strings.HasPrefix(name,"13-"){check(!strings.Contains(out,"01234567"),"notification contains OTP "+name)}
   count++
  }
  fmt.Println("PASS exact source template",name,"FR EN AR")
 }
 check(count==39,"39 render cases required");fmt.Println("RESULT Q9 13 templates x 3 languages = 39 static Go rendering cases PASS (not live provider events)")
}
