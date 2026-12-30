// Test harness only. Disallow outbound TCP sockets, including DNS-resolved external hosts.
const net=require('node:net'),dns=require('node:dns');
const allowed=new Set(['127.0.0.1','::1','localhost','::ffff:127.0.0.1']);
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 let first=args[0];if(Array.isArray(first))first=first[0];
 const opt=typeof first==='object'&&first!==null?first:typeof first==='number'?{port:first,host:typeof args[1]==='string'?args[1]:'localhost'}:{path:first};
 if(opt.path||!allowed.has(opt.host??opt.hostname??'localhost'))throw Error('test network blocked: non-loopback destination');
 return connect.apply(this,args);
};
const lookup=dns.lookup;
dns.lookup=function(host,...args){if(!allowed.has(host))throw Error('test DNS blocked: non-loopback destination');return lookup.call(this,host,...args)};
