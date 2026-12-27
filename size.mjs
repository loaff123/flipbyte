export function size(w,h,n){
  if(![w,h,n].every(Number.isInteger)||w<1||h<1||w>512||h>512||
    n<1||n>120||w*h*n*n>24000000)throw Error('size')
}
